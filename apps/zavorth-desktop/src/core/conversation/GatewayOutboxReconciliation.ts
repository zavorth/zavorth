import type {
  ConversationElementContext,
  ConversationOutboxRecord,
  ConversationSubmissionKey,
  ConversationTarget,
  GatewayClient,
  RoomSendResult,
  SessionId,
} from '@zavorth/gateway-client-core';
import {
  buildConversationSendResult,
  convertHostResultToPersistedReceipt,
  isTargetMatchingRoute,
  normalizeConversationWireResult,
  parsePersistedOutboxPayload,
  parsePersistedResult,
  serializePersistedResult,
  serializeWireAttachments,
  type DirectDeliveryResult,
  type MentionDeliveryInput,
  type MentionDeliveryResult,
  type PersistedOutboxPayload,
} from './ConversationService.js';
import { findMessageMentions } from './MessageRouter.js';
import type {
  HostSubmissionReconciliationStatus,
  OutboxReconciliationPort,
} from './OutboxRecoveryService.js';

export type GatewayReconciliationRpcClient = Pick<
  GatewayClient,
  'reconcileConversationSubmission' | 'sendRoomMessage' | 'sendMessage'
> & {
  /** Optional so legacy test doubles remain valid; production clients provide it. */
  readonly sendConversationMessage?: GatewayClient['sendConversationMessage'];
};

export interface LocalReplayInput {
  readonly record: ConversationOutboxRecord;
  readonly payload: PersistedOutboxPayload;
  readonly sessionId: SessionId;
  readonly message: string;
  readonly elementContext?: ConversationElementContext;
}

export interface SelectedRouteReplayInput {
  readonly record: ConversationOutboxRecord;
  readonly payload: PersistedOutboxPayload;
}

export type LocalDispatcherFn = (
  input: LocalReplayInput,
) => Promise<DirectDeliveryResult | string>;

/**
 * Productive OutboxReconciliationPort adapter that converts host receipts into
 * the canonical versioned `ConversationServiceSendResult` envelope and
 * preserves explicit local/selected-direct/explicit-direct/selected-room/explicit-room
 * delivery routes across redispatch and restart.
 */
export class GatewayOutboxReconciliationAdapter implements OutboxReconciliationPort {
  readonly #getClient: () => GatewayReconciliationRpcClient | null;
  readonly #dispatchLocal?: LocalDispatcherFn;
  readonly #isSelected?: (target: ConversationTarget) => boolean;
  readonly #dispatchSelectedDirect?: (input: SelectedRouteReplayInput) => Promise<DirectDeliveryResult>;
  readonly #dispatchSelectedRoom?: (input: SelectedRouteReplayInput) => Promise<RoomSendResult>;
  readonly #deliverMention?: (input: MentionDeliveryInput) => Promise<void>;

  constructor(options: {
    readonly getClient: () => GatewayReconciliationRpcClient | null;
    readonly dispatchLocal?: LocalDispatcherFn;
    readonly isSelected?: (target: ConversationTarget) => boolean;
    readonly dispatchSelectedDirect?: (input: SelectedRouteReplayInput) => Promise<DirectDeliveryResult>;
    readonly dispatchSelectedRoom?: (input: SelectedRouteReplayInput) => Promise<RoomSendResult>;
    readonly deliverMention?: (input: MentionDeliveryInput) => Promise<void>;
  }) {
    this.#getClient = options.getClient;
    this.#dispatchLocal = options.dispatchLocal;
    this.#isSelected = options.isSelected;
    this.#dispatchSelectedDirect = options.dispatchSelectedDirect;
    this.#dispatchSelectedRoom = options.dispatchSelectedRoom;
    this.#deliverMention = options.deliverMention;
  }

  async reconcileSubmission(
    key: ConversationSubmissionKey,
    record?: ConversationOutboxRecord,
  ): Promise<HostSubmissionReconciliationStatus> {
    const client = this.#getClient();
    if (!client) {
      return { status: 'indeterminate', reason: 'Gateway client is disconnected.' };
    }
    try {
      const res = await client.reconcileConversationSubmission({ clientId: key.clientId });
      if (res.status === 'found_completed') {
        const parsedPayload = record?.payloadJson
          ? tryParseOutboxPayload(record.payloadJson, key)
          : null;
        try {
          const envelope = convertHostResultToPersistedReceipt({
            hostResult: res.result,
            key,
            target: parsedPayload?.target,
            attachments: parsedPayload?.attachments,
          });
          const resultJson = serializePersistedResult(envelope);
          parsePersistedResult(resultJson);
          return { status: 'found_completed', resultJson };
        } catch (conversionError: unknown) {
          return {
            status: 'indeterminate',
            reason: conversionError instanceof Error
              ? conversionError.message
              : 'Host returned an unrecognized receipt payload.',
          };
        }
      }
      if (res.status === 'definitely_absent') {
        return { status: 'definitely_absent' };
      }
      return { status: 'indeterminate', reason: res.reason };
    } catch (error: unknown) {
      return {
        status: 'indeterminate',
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async redispatchSubmission(record: ConversationOutboxRecord): Promise<string> {
    if (!record.payloadJson) {
      throw new Error('Cannot redispatch submission without stored payload.');
    }
    const payload = parsePersistedOutboxPayload(record.payloadJson, record.key);
    const { target, route, message } = payload;

    if (!isTargetMatchingRoute(target, route)) {
      throw new Error('Cannot safely replay submission: persisted route does not match target.');
    }
    if (payload.attachments?.some((item) => item.textContent === undefined && !item.uploadReceipt)) {
      throw new Error('Cannot safely replay submission with an unuploaded binary attachment.');
    }

    if (route.kind === 'local') {
      if (!this.#dispatchLocal) {
        throw new Error('Cannot safely replay local submission without a local dispatcher.');
      }
      const localRaw = await this.#dispatchLocal({
        record,
        payload,
        sessionId: route.sessionId,
        message,
        ...(payload.elementContext ? { elementContext: payload.elementContext } : {}),
      });
      if (typeof localRaw === 'string') {
        parsePersistedResult(localRaw);
        return localRaw;
      }
      const mentionDeliveries = await this.#replayMentions(payload, localRaw.ok !== false);
      const envelope = buildConversationSendResult({
        target,
        clientId: record.key.clientId,
        raw: localRaw,
        mentionDeliveries,
        attachments: payload.attachments,
      });
      const serialized = serializePersistedResult(envelope);
      parsePersistedResult(serialized);
      return serialized;
    }

    const client = this.#getClient();
    const isCurrentlySelected = this.#isSelected?.(target) === true;
    const wireAttachments = serializeWireAttachments(payload.attachments);

    if (route.kind === 'conversation') {
      if (!client) {
        throw new Error('Gateway client is disconnected.');
      }
      if (!client.sendConversationMessage) {
        throw new Error('Gateway client does not support conversation-plane replay.');
      }
      const wire = await client.sendConversationMessage({
        conversationId: route.conversationId,
        clientId: record.key.clientId,
        body: message,
        ...(wireAttachments ? { attachments: wireAttachments } : {}),
      });
      const receipt = normalizeConversationWireResult(route.conversationId, wire);
      const envelope = buildConversationSendResult({
        target,
        clientId: record.key.clientId,
        raw: receipt,
        mentionDeliveries: [],
        attachments: payload.attachments,
      });
      const serialized = serializePersistedResult(envelope);
      parsePersistedResult(serialized);
      return serialized;
    }

    if (route.kind === 'selected_room' || route.kind === 'explicit_room') {
      let roomResult: RoomSendResult;
      if (route.kind === 'selected_room' && isCurrentlySelected && this.#dispatchSelectedRoom) {
        roomResult = await this.#dispatchSelectedRoom({ record, payload });
      } else {
        if (!client) {
          throw new Error('Gateway client is disconnected.');
        }
        roomResult = await client.sendRoomMessage({
          groupId: route.groupId,
          message,
          clientId: record.key.clientId,
          ...(wireAttachments ? { attachments: wireAttachments } : {}),
        });
      }
      const envelope = buildConversationSendResult({
        target,
        clientId: record.key.clientId,
        raw: roomResult,
        mentionDeliveries: [],
        attachments: payload.attachments,
      });
      const serialized = serializePersistedResult(envelope);
      parsePersistedResult(serialized);
      return serialized;
    }

    let directResult: DirectDeliveryResult;
    if (route.kind === 'selected_direct' && isCurrentlySelected && this.#dispatchSelectedDirect) {
      directResult = await this.#dispatchSelectedDirect({ record, payload });
    } else {
      if (!client) {
        throw new Error('Gateway client is disconnected.');
      }
      directResult = await client.sendMessage({
        sessionId: route.sessionId,
        message,
        clientId: record.key.clientId,
        ...(wireAttachments ? { attachments: wireAttachments } : {}),
      });
    }

    const mentionDeliveries = await this.#replayMentions(payload, directResult.ok !== false);
    const envelope = buildConversationSendResult({
      target,
      clientId: record.key.clientId,
      raw: directResult,
      mentionDeliveries,
      attachments: payload.attachments,
    });
    const serialized = JSON.stringify(envelope);
    parsePersistedResult(serialized);
    return serialized;
  }

  async #replayMentions(
    payload: PersistedOutboxPayload,
    accepted: boolean,
  ): Promise<readonly MentionDeliveryResult[]> {
    if (!accepted || !this.#deliverMention || !payload.mentionCandidates?.length) {
      return [];
    }
    const mentions = findMessageMentions(payload.message, payload.mentionCandidates)
      .filter((candidate) => candidate.agentId && candidate.agentId !== payload.activeAgentId);
    const results: MentionDeliveryResult[] = [];
    for (const mention of mentions) {
      const agentId = mention.agentId!;
      try {
        await this.#deliverMention({
          agentId,
          message: payload.message,
          clientId: payload.clientId,
        });
        results.push({ agentId, ok: true });
      } catch (error: unknown) {
        results.push({
          agentId,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return results;
  }
}

function tryParseOutboxPayload(
  payloadJson: string,
  key: ConversationSubmissionKey,
): PersistedOutboxPayload | null {
  try {
    return parsePersistedOutboxPayload(payloadJson, key);
  } catch {
    return null;
  }
}
