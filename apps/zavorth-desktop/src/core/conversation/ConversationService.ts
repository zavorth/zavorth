import type {
  ChannelConversationTarget,
  ClientId,
  ConversationDeliveryStatus,
  ConversationElementContext,
  ConversationId,
  ConversationPersistencePort,
  ConversationSubmissionKey,
  ConversationTarget,
  DirectConversationTarget,
  GroupId,
  MessageId,
  RoomSendResult,
  SessionId,
  SessionSendResult,
} from '@zavorth/gateway-client-core';
import type { ChatAttachment, ChatAttachmentKind } from '@zavorth/ui';
import type { ConversationAuthorizationPort } from '../authorization/AuthorizationService.js';
import { findMessageMentions, type MessageRouteCandidate } from './MessageRouter.js';
import { selectedConversationStore } from './ConversationStore.js';
import { channelForTarget, messageForSubmission } from './ConversationRecordFactory.js';

export const MAX_CONVERSATION_MESSAGE_LENGTH = 200_000;
export const DEFAULT_ELEMENT_INSPECTION_PROMPT = 'Inspect and refactor attached element';
export const CONVERSATION_RECEIPT_VERSION = 1 as const;

export type ConversationDeliveryRoute =
  | { readonly kind: 'local'; readonly sessionId: SessionId }
  | { readonly kind: 'selected_direct'; readonly sessionId: SessionId }
  | { readonly kind: 'explicit_direct'; readonly sessionId: SessionId }
  | {
      readonly kind: 'selected_room';
      readonly groupId: GroupId;
      readonly memberSessionIds: readonly SessionId[];
    }
  | {
      readonly kind: 'explicit_room';
      readonly groupId: GroupId;
      readonly memberSessionIds: readonly SessionId[];
    }
  | {
      readonly kind: 'conversation';
      readonly conversationId: ConversationId;
    };

export interface DirectConversationDeliveryReceipt {
  readonly ok: boolean;
  readonly sessionId: string;
  readonly messageId?: string;
  readonly status?: string;
}

export type DirectDeliveryResult = SessionSendResult | DirectConversationDeliveryReceipt;

export interface DirectDeliveryInput {
  readonly target: DirectConversationTarget;
  readonly clientId: ClientId;
  readonly message: string;
  readonly elementContext?: ConversationElementContext;
  readonly attachments?: readonly ConversationAttachment[];
  readonly route?: ConversationDeliveryRoute;
}

export interface RoomDeliveryInput {
  readonly target: ChannelConversationTarget;
  readonly clientId: ClientId;
  readonly message: string;
  readonly attachments?: readonly ConversationAttachment[];
  readonly route?: ConversationDeliveryRoute;
}

export interface ConversationPlaneDeliveryInput {
  readonly target: ChannelConversationTarget;
  readonly clientId: ClientId;
  readonly message: string;
  readonly attachments?: readonly ConversationAttachment[];
  readonly route?: ConversationDeliveryRoute;
}

export interface MentionDeliveryInput {
  readonly agentId: string;
  readonly message: string;
  readonly clientId: ClientId;
}

export interface ConversationDeliveryPort {
  sendDirect(input: DirectDeliveryInput): Promise<DirectDeliveryResult>;
  sendRoom(input: RoomDeliveryInput): Promise<RoomSendResult>;
  /**
   * Optional host conversation-plane delivery. Required when a channel target
   * carries `deliveryPlane: 'conversation'`; falling back to room routing would
   * silently use a different transport and is rejected by the service.
   */
  sendConversation?(input: ConversationPlaneDeliveryInput): Promise<DirectDeliveryResult>;
  deliverMention(input: MentionDeliveryInput): Promise<void>;
  resolveRoute?(target: ConversationTarget): ConversationDeliveryRoute;
}

export interface ConversationSelectionPort {
  get(): ConversationTarget | null;
}

export interface ConversationServiceOptions {
  readonly selection?: ConversationSelectionPort;
  readonly delivery: ConversationDeliveryPort;
  readonly authorization: ConversationAuthorizationPort;
  readonly persistence?: ConversationPersistencePort;
  readonly idempotencyCapacity?: number;
  readonly createClientId?: () => ClientId;
  readonly workerId?: string;
  readonly leaseDurationMs?: number;
  readonly onNeedsReconciliation?: (key: ConversationSubmissionKey) => void;
}

export interface ConversationAttachmentUploadReceipt {
  readonly uploadId: string;
  readonly filePath: string;
  readonly byteSize: number;
  readonly sha256: string;
  readonly mimeType: string;
}

export interface ConversationAttachment {
  readonly name: string;
  readonly mimeType: string;
  readonly size: number;
  readonly textContent?: string;
  readonly uploadReceipt?: ConversationAttachmentUploadReceipt;
}

export interface SendConversationMessageInput {
  readonly message: string;
  readonly clientId?: ClientId;
  readonly target?: ConversationTarget;
  readonly elementContext?: ConversationElementContext;
  readonly attachments?: readonly ConversationAttachment[];
  readonly mentionCandidates?: readonly MessageRouteCandidate[];
  readonly activeAgentId?: string;
  readonly resolvedRoute?: ConversationDeliveryRoute;
}

export interface MentionDeliveryResult {
  readonly agentId: string;
  readonly ok: boolean;
  readonly error?: string;
}

export interface ConversationServiceSendResult {
  readonly receiptVersion?: typeof CONVERSATION_RECEIPT_VERSION;
  readonly conversation: ConversationTarget;
  readonly conversationId: ConversationId;
  readonly clientId: ClientId;
  readonly backend: ConversationTarget['backend'];
  readonly kind: ConversationTarget['kind'];
  readonly status: ConversationDeliveryStatus;
  readonly messageId?: MessageId;
  readonly raw: DirectDeliveryResult | RoomSendResult;
  readonly mentionDeliveries: readonly MentionDeliveryResult[];
  readonly attachments?: readonly ConversationAttachment[];
}

export interface PersistedOutboxPayload {
  readonly version: 1;
  readonly target: ConversationTarget;
  readonly route: ConversationDeliveryRoute;
  readonly message: string;
  readonly rawMessage: string;
  readonly clientId: ClientId;
  readonly elementContext?: ConversationElementContext;
  readonly attachments?: readonly ConversationAttachment[];
  readonly mentionCandidates?: readonly MessageRouteCandidate[];
  readonly activeAgentId?: string;
}

export type ConversationServiceErrorCode =
  | 'no_active_conversation'
  | 'empty_message'
  | 'message_too_large'
  | 'idempotency_conflict'
  | 'idempotency_pending'
  | 'idempotency_unresolved'
  | 'persistence_corrupt'
  | 'delivery_rejected';

export class ConversationServiceError extends Error {
  readonly code: ConversationServiceErrorCode;

  constructor(code: ConversationServiceErrorCode, message: string) {
    super(message);
    this.name = 'ConversationServiceError';
    this.code = code;
  }
}

interface IdempotencyEntry {
  readonly fingerprint: string;
  readonly operation: Promise<ConversationServiceSendResult>;
}

interface SendContext {
  readonly target: ConversationTarget;
  readonly route: ConversationDeliveryRoute;
  readonly message: string;
  readonly clientId: ClientId;
  readonly input: SendConversationMessageInput;
  readonly key: string;
  readonly submissionKey: ConversationSubmissionKey;
  readonly fingerprint: string;
}

/** One application-level path for selection-aware direct and room message delivery. */
export class ConversationService {
  readonly #selection: ConversationSelectionPort;
  readonly #delivery: ConversationDeliveryPort;
  readonly #authorization: ConversationAuthorizationPort;
  readonly #persistence?: ConversationPersistencePort;
  readonly #idempotencyCapacity: number;
  readonly #createClientId: () => ClientId;
  readonly #workerId: string;
  readonly #leaseDurationMs: number;
  readonly #onNeedsReconciliation?: (key: ConversationSubmissionKey) => void;
  readonly #idempotencyEntries = new Map<string, IdempotencyEntry>();

  constructor(options: ConversationServiceOptions) {
    this.#selection = options.selection ?? selectedConversationStore;
    this.#delivery = options.delivery;
    this.#authorization = options.authorization;
    this.#persistence = options.persistence;
    this.#idempotencyCapacity = options.idempotencyCapacity ?? 1_000;
    this.#createClientId = options.createClientId ?? createConversationClientId;
    this.#workerId = options.workerId ?? `conversation-worker-${crypto.randomUUID()}`;
    this.#leaseDurationMs = options.leaseDurationMs ?? 30_000;
    this.#onNeedsReconciliation = options.onNeedsReconciliation;
    if (!Number.isInteger(this.#idempotencyCapacity) || this.#idempotencyCapacity < 1) {
      throw new Error('The conversation idempotency capacity must be a positive integer.');
    }
    if (!Number.isInteger(this.#leaseDurationMs) || this.#leaseDurationMs < 1_000) {
      throw new Error('The conversation outbox lease must be at least 1,000 milliseconds.');
    }
  }

  async send(input: SendConversationMessageInput): Promise<ConversationServiceSendResult> {
    const target = input.target ?? this.#selection.get();
    if (!target) {
      throw new ConversationServiceError('no_active_conversation', 'No active conversation is selected.');
    }
    const message = normalizeMessage(input.message, input.elementContext);
    const clientId = input.clientId ?? this.#createClientId();
    this.#authorization.authorize(target, 'write');

    const route =
      input.resolvedRoute
      ?? this.#delivery.resolveRoute?.(target)
      ?? defaultRouteForTarget(target, this.#selection.get());

    const submissionKey = {
      orgId: target.orgId,
      userId: this.#authorization.actorId,
      clientId,
    };
    const key = idempotencyKey(submissionKey);
    const fingerprint = submissionFingerprint({ ...input, target, message, clientId });
    const existing = this.#idempotencyEntries.get(key);
    if (existing) return this.#reuse(existing, fingerprint);
    return this.#start({ target, route, message, clientId, input, key, submissionKey, fingerprint });
  }

  #reuse(entry: IdempotencyEntry, fingerprint: string): Promise<ConversationServiceSendResult> {
    if (entry.fingerprint !== fingerprint) {
      throw new ConversationServiceError(
        'idempotency_conflict',
        'The client id was already used for a different conversation submission.',
      );
    }
    return entry.operation;
  }

  #start(context: SendContext): Promise<ConversationServiceSendResult> {
    const operation = this.#perform(context);
    this.#remember(context.key, { fingerprint: context.fingerprint, operation });
    void operation.catch(() => this.#forgetFailed(context.key, operation));
    return operation;
  }

  async #perform(context: SendContext): Promise<ConversationServiceSendResult> {
    if (!this.#persistence) return this.#deliver(context);
    const createdAt = Date.now();
    const baseMessage = messageForSubmission({
      target: context.target,
      actorId: context.submissionKey.userId,
      clientId: context.clientId,
      body: context.message,
      createdAt,
      elementContext: context.input.elementContext,
    });
    const persistedMessage = context.input.attachments?.length
      ? {
          ...baseMessage,
          metadata: {
            ...(baseMessage.metadata ?? {}),
            attachments: context.input.attachments,
          },
        }
      : baseMessage;

    const payload: PersistedOutboxPayload = {
      version: 1,
      target: context.target,
      route: context.route,
      message: context.message,
      rawMessage: context.input.message,
      clientId: context.clientId,
      ...(context.input.elementContext ? { elementContext: context.input.elementContext } : {}),
      ...(context.input.attachments?.length ? { attachments: context.input.attachments } : {}),
      ...(context.input.mentionCandidates?.length
        ? { mentionCandidates: context.input.mentionCandidates }
        : {}),
      ...(context.input.activeAgentId ? { activeAgentId: context.input.activeAgentId } : {}),
    };

    const begin = await this.#persistence.beginSubmission({
      key: context.submissionKey,
      channel: channelForTarget(context.target, context.submissionKey.userId, createdAt),
      message: persistedMessage,
      fingerprint: context.fingerprint,
      createdAt,
      payloadJson: JSON.stringify(payload),
    });
    if (begin.status === 'replay') return parsePersistedResult(begin.resultJson);
    if (begin.status === 'conflict') {
      throw new ConversationServiceError(
        'idempotency_conflict',
        'The client id was already used for a different conversation submission.',
      );
    }
    if (begin.status === 'pending') {
      throw new ConversationServiceError(
        'idempotency_pending',
        'The client id belongs to a submission whose delivery is still unresolved.',
      );
    }
    if (begin.status === 'failed') {
      throw new ConversationServiceError(
        'idempotency_unresolved',
        `The previous delivery was not confirmed: ${begin.error}`,
      );
    }

    const claimed = await this.#persistence.claimOutboxSubmission({
      key: context.submissionKey,
      workerId: this.#workerId,
      leaseDurationMs: this.#leaseDurationMs,
      now: Date.now(),
    });
    if (!claimed) {
      throw new ConversationServiceError(
        'idempotency_pending',
        'The client id belongs to a submission already claimed by another delivery worker.',
      );
    }

    try {
      const result = await this.#deliver(context);
      await this.#persistence.completeSubmission({
        key: context.submissionKey,
        resultJson: serializePersistedResult(result),
        updatedAt: Date.now(),
        workerId: this.#workerId,
      });
      return result;
    } catch (error: unknown) {
      await this.#recordFailure(context.submissionKey, error);
      throw error;
    }
  }

  async #recordFailure(key: ConversationSubmissionKey, error: unknown): Promise<void> {
    if (!this.#persistence) return;
    try {
      const updatedAt = Date.now();
      await this.#persistence.markSubmissionNeedsReconciliation({
        key,
        workerId: this.#workerId,
        error: errorMessage(error),
        nextAttemptAt: updatedAt,
        updatedAt,
      });
      this.#onNeedsReconciliation?.(key);
    } catch (persistenceError: unknown) {
      throw new AggregateError(
        [error, persistenceError],
        'The delivery failed and its reconciliation state could not be persisted.',
      );
    }
  }

  async #deliver(context: SendContext): Promise<ConversationServiceSendResult> {
    const { target, route, message, clientId, input } = context;
    const raw = target.kind === 'direct'
      ? await this.#delivery.sendDirect({
          target,
          message,
          clientId,
          elementContext: input.elementContext,
          attachments: input.attachments,
          route,
        })
      : route.kind === 'conversation'
        ? await this.#sendConversationPlane({
            target,
            message,
            clientId,
            attachments: input.attachments,
            route,
          })
        : await this.#delivery.sendRoom({
            target,
            message,
            clientId,
            attachments: input.attachments,
            route,
          });
    const status = deliveryStatus(raw);
    const mentionDeliveries = target.kind === 'direct' && status !== 'rejected'
      ? await this.#deliverMentions(message, clientId, input)
      : [];
    return buildConversationSendResult({
      target,
      clientId,
      raw,
      mentionDeliveries,
      attachments: input.attachments,
    });
  }

  async #sendConversationPlane(
    input: ConversationPlaneDeliveryInput,
  ): Promise<DirectDeliveryResult> {
    const sendConversation = this.#delivery.sendConversation;
    if (!sendConversation) {
      throw new ConversationServiceError(
        'delivery_rejected',
        'The conversation-plane delivery adapter is not configured for this channel.',
      );
    }
    return sendConversation(input);
  }

  async #deliverMentions(
    message: string,
    clientId: ClientId,
    input: SendConversationMessageInput,
  ): Promise<readonly MentionDeliveryResult[]> {
    const candidates = input.mentionCandidates ?? [];
    const mentions = findMessageMentions(message, candidates)
      .filter((candidate) => candidate.agentId && candidate.agentId !== input.activeAgentId);
    const results: MentionDeliveryResult[] = [];
    for (const mention of mentions) {
      results.push(await this.#deliverMention(mention.agentId!, message, clientId));
    }
    return results;
  }

  async #deliverMention(
    agentId: string,
    message: string,
    clientId: ClientId,
  ): Promise<MentionDeliveryResult> {
    try {
      await this.#delivery.deliverMention({ agentId, message, clientId });
      return { agentId, ok: true };
    } catch (error: unknown) {
      return { agentId, ok: false, error: errorMessage(error) };
    }
  }

  #remember(key: string, entry: IdempotencyEntry): void {
    if (this.#idempotencyEntries.size >= this.#idempotencyCapacity) {
      const oldest = this.#idempotencyEntries.keys().next().value;
      if (oldest !== undefined) this.#idempotencyEntries.delete(oldest);
    }
    this.#idempotencyEntries.set(key, entry);
  }

  #forgetFailed(key: string, operation: Promise<ConversationServiceSendResult>): void {
    if (this.#idempotencyEntries.get(key)?.operation === operation) {
      this.#idempotencyEntries.delete(key);
    }
  }
}

export function createConversationClientId(): ClientId {
  return `conversation-${crypto.randomUUID()}` as ClientId;
}

export function assertConversationAccepted(result: ConversationServiceSendResult): void {
  if (result.status !== 'rejected') return;
  throw new ConversationServiceError('delivery_rejected', 'The conversation backend rejected the message.');
}

export function defaultRouteForTarget(
  target: ConversationTarget,
  selected: ConversationTarget | null,
): ConversationDeliveryRoute {
  const sameSelection =
    selected !== null
    && selected.id === target.id
    && selected.kind === target.kind
    && selected.backend === target.backend;
  if (target.backend === 'local') {
    if (target.kind !== 'direct') {
      throw new Error('Local conversation targets must use direct delivery.');
    }
    return { kind: 'local', sessionId: target.sessionId };
  }
  if (target.kind === 'direct') {
    return {
      kind: sameSelection ? 'selected_direct' : 'explicit_direct',
      sessionId: target.sessionId,
    };
  }
  if (target.deliveryPlane === 'conversation') {
    return { kind: 'conversation', conversationId: target.id };
  }
  return {
    kind: sameSelection ? 'selected_room' : 'explicit_room',
    groupId: target.groupId,
    memberSessionIds: target.memberSessionIds,
  };
}

export function isTargetMatchingRoute(
  target: ConversationTarget,
  route: ConversationDeliveryRoute,
): boolean {
  if (route.kind === 'local') {
    return target.backend === 'local' && target.kind === 'direct' && target.sessionId === route.sessionId;
  }
  if (route.kind === 'selected_direct' || route.kind === 'explicit_direct') {
    return target.backend === 'gateway' && target.kind === 'direct' && target.sessionId === route.sessionId;
  }
  if (route.kind === 'conversation') {
    return target.backend === 'gateway'
      && target.kind === 'channel'
      && target.deliveryPlane === 'conversation'
      && target.id === route.conversationId;
  }
  return target.backend === 'gateway' && target.kind === 'channel' && target.groupId === route.groupId;
}

export function toChatAttachments(
  attachments?: readonly ConversationAttachment[],
): readonly ChatAttachment[] | undefined {
  if (!attachments?.length) return undefined;
  return attachments.map((item, idx) => {
    const mime = item.mimeType || 'application/octet-stream';
    const receipt = item.uploadReceipt;
    const kind: ChatAttachmentKind = mime.startsWith('image/')
      ? 'image'
      : mime.startsWith('audio/')
        ? 'audio'
        : mime.startsWith('video/')
          ? 'video'
          : 'file';
    return {
      id: receipt?.uploadId ?? `att_${idx}_${item.name}`,
      kind,
      name: item.name,
      mimeType: mime,
      sizeBytes: item.size,
      ...(receipt?.filePath ? { filePath: receipt.filePath } : {}),
      ...(item.textContent !== undefined ? { previewText: item.textContent } : {}),
      // The control socket resolves and reads the real bytes only when the
      // upload identity is on the wire. Keep both spellings the host accepts so
      // audio, images, and files arrive as content instead of metadata.
      ...(receipt
        ? {
            uploadId: receipt.uploadId,
            uploadReceipt: receipt,
          }
        : {}),
    };
  });
}

export function toConversationAttachments(
  attachments?: readonly ChatAttachment[],
): readonly ConversationAttachment[] | undefined {
  if (!attachments?.length) return undefined;
  return attachments.map((item) => {
    const receipt = item.uploadReceipt;
    return {
      name: item.name,
      mimeType: item.mimeType || receipt?.mimeType || 'application/octet-stream',
      size: item.sizeBytes ?? receipt?.byteSize ?? 0,
      ...(item.previewText !== undefined ? { textContent: item.previewText } : {}),
      ...(receipt ? { uploadReceipt: receipt } : {}),
    };
  });
}

export function serializeWireAttachments(
  attachments?: readonly ConversationAttachment[],
): readonly Record<string, unknown>[] | undefined {
  if (!attachments?.length) return undefined;
  return attachments.map((item) => ({
    ...(item.uploadReceipt ? { id: item.uploadReceipt.uploadId } : {}),
    name: item.name,
    type: item.mimeType || 'application/octet-stream',
    mimeType: item.mimeType || 'application/octet-stream',
    size: item.size,
    ...(item.textContent !== undefined ? { text: item.textContent, textContent: item.textContent } : {}),
    ...(item.uploadReceipt
      ? {
          uploadId: item.uploadReceipt.uploadId,
          localPath: item.uploadReceipt.filePath,
          uploadReceipt: item.uploadReceipt,
        }
      : {}),
    source: 'zavorthDesktopUpload',
  }));
}

export function buildConversationSendResult(input: {
  readonly target: ConversationTarget;
  readonly clientId: ClientId;
  readonly raw: DirectDeliveryResult | RoomSendResult;
  readonly mentionDeliveries?: readonly MentionDeliveryResult[];
  readonly attachments?: readonly ConversationAttachment[];
}): ConversationServiceSendResult {
  const status = deliveryStatus(input.raw);
  const messageId = directMessageId(input.raw);
  return {
    receiptVersion: CONVERSATION_RECEIPT_VERSION,
    conversation: input.target,
    conversationId: input.target.id,
    clientId: input.clientId,
    backend: input.target.backend,
    kind: input.target.kind,
    status,
    ...(messageId ? { messageId } : {}),
    raw: input.raw,
    mentionDeliveries: input.mentionDeliveries ?? [],
    ...(input.attachments?.length ? { attachments: input.attachments } : {}),
  };
}

/**
 * Maps the host `conversation.send` envelope onto the existing direct-delivery
 * receipt shape. The durable outbox already knows how to persist this shape, so
 * conversation-plane sends keep the same idempotent replay semantics as
 * direct/room sends instead of inventing a parallel receipt format.
 */
export function normalizeConversationWireResult(
  conversationId: ConversationId,
  wire: { readonly replayed: boolean; readonly result: unknown },
): DirectConversationDeliveryReceipt {
  const record = isRecord(wire.result) ? wire.result : {};
  const ok = record.ok !== false;
  const messageId = typeof record.messageId === 'string' && record.messageId.trim()
    ? record.messageId
    : undefined;
  const status = typeof record.status === 'string' && record.status.trim()
    ? record.status
    : ok ? 'accepted' : 'rejected';
  return {
    ok,
    sessionId: typeof record.sessionId === 'string' && record.sessionId.trim()
      ? record.sessionId
      : conversationId,
    ...(messageId ? { messageId } : {}),
    status,
  };
}

/**
 * Serializes a delivery receipt for the durable outbox.
 *
 * The Gateway's `sendMessage` response carries presentation payloads (session
 * snapshot, resource impact, mode decisions) that no receipt consumer reads.
 * They can exceed the 8 MB IPC limit once a session contains inline media, and
 * persisting them made restart recovery fail after a successful send. Build the
 * durable receipt from an allowlist instead of copying the raw response.
 */
export function serializePersistedResult(result: ConversationServiceSendResult): string {
  const receipt: ConversationServiceSendResult = {
    receiptVersion: CONVERSATION_RECEIPT_VERSION,
    conversation: result.conversation,
    conversationId: result.conversationId,
    clientId: result.clientId,
    backend: result.backend,
    kind: result.kind,
    status: result.status,
    ...(result.messageId ? { messageId: result.messageId } : {}),
    raw: compactDeliveryResult(result.raw),
    mentionDeliveries: result.mentionDeliveries.map((item) => ({
      agentId: item.agentId,
      ok: item.ok,
      ...(item.error ? { error: item.error } : {}),
    })),
    ...(result.attachments?.length
      ? {
          attachments: result.attachments.map((item) => ({
            name: item.name,
            mimeType: item.mimeType,
            size: item.size,
            ...(item.uploadReceipt ? { uploadReceipt: item.uploadReceipt } : {}),
          })),
        }
      : {}),
  };
  return JSON.stringify(receipt);
}

function compactDeliveryResult(
  raw: DirectDeliveryResult | RoomSendResult,
): DirectDeliveryResult | RoomSendResult {
  if ('assignments' in raw) {
    return {
      groupId: raw.groupId,
      turnId: raw.turnId,
      policy: raw.policy,
      reason: raw.reason,
      recipients: raw.recipients,
      assignments: raw.assignments.map((item) => ({
        sessionId: item.sessionId,
        ok: item.ok,
        ...(item.error ? { error: item.error } : {}),
      })),
      ...(raw.strategy ? { strategy: raw.strategy } : {}),
      ...(raw.evaluations?.length ? { evaluations: raw.evaluations } : {}),
    };
  }
  const receipt: DirectConversationDeliveryReceipt & { taskId?: string; error?: string } = {
    ok: raw.ok,
    sessionId: raw.sessionId,
    ...(raw.messageId ? { messageId: raw.messageId } : {}),
    ...(raw.status ? { status: raw.status } : {}),
  };
  const taskId = 'taskId' in raw ? raw.taskId : undefined;
  if (typeof taskId === 'string' && taskId) receipt.taskId = taskId;
  const error = 'error' in raw ? raw.error : undefined;
  if (typeof error === 'string' && error) receipt.error = error;
  return receipt;
}

export function convertHostResultToPersistedReceipt(input: {
  readonly hostResult: unknown;
  readonly key: ConversationSubmissionKey;
  readonly target?: ConversationTarget;
  readonly attachments?: readonly ConversationAttachment[];
}): ConversationServiceSendResult {
  let candidate: unknown = input.hostResult;
  if (
    isRecord(candidate)
    && 'replayed' in candidate
    && 'result' in candidate
    && typeof candidate.conversationId === 'string'
  ) {
    candidate = candidate.result;
  }

  if (isRecord(candidate) && isConversationTarget(candidate.conversation) && isDeliveryResult(candidate.raw)) {
    const parsed = parsePersistedResult(JSON.stringify(candidate));
    if (parsed.clientId !== input.key.clientId) {
      throw new Error('Host receipt clientId does not match the reconciled submission.');
    }
    return parsed;
  }

  const target = input.target ?? deriveTargetFromHostResult(candidate, input.key);
  if (!target) {
    throw new Error('Cannot determine conversation target for host receipt conversion.');
  }

  const raw = normalizeHostDeliveryResult(candidate, target);
  return buildConversationSendResult({
    target,
    clientId: input.key.clientId,
    raw,
    mentionDeliveries: [],
    attachments: input.attachments,
  });
}

export function parsePersistedOutboxPayload(
  payloadJson: string,
  fallbackKey?: ConversationSubmissionKey,
): PersistedOutboxPayload {
  const parsed: unknown = JSON.parse(payloadJson);
  if (!isRecord(parsed)) {
    throw new Error('Persisted outbox payload must be an object.');
  }
  const target = normalizeTargetInput(parsed.target, fallbackKey);
  if (!target) {
    throw new Error('Persisted outbox payload is missing a valid conversation target.');
  }
  const route = parsed.route === undefined
    ? defaultRouteForTarget(target, null)
    : parseRoute(parsed.route);
  if (!isTargetMatchingRoute(target, route)) {
    throw new Error('Persisted outbox route contradicts the stored conversation target.');
  }

  const clientId = typeof parsed.clientId === 'string' && parsed.clientId.trim()
    ? (parsed.clientId as ClientId)
    : fallbackKey?.clientId;
  if (!clientId) {
    throw new Error('Persisted outbox payload is missing clientId.');
  }

  const message = typeof parsed.message === 'string' ? parsed.message : '';
  const rawMessage = typeof parsed.rawMessage === 'string' ? parsed.rawMessage : message;
  const elementContext = parsed.elementContext === undefined
    ? undefined
    : parseElementContext(parsed.elementContext);
  if (!message.trim() && !elementContext) {
    throw new Error('Persisted outbox payload has an empty message.');
  }

  const attachments = parsed.attachments === undefined
    ? undefined
    : parseAttachments(parsed.attachments);
  const mentionCandidates = parsed.mentionCandidates === undefined
    ? undefined
    : parseMentionCandidates(parsed.mentionCandidates);
  const activeAgentId = typeof parsed.activeAgentId === 'string' ? parsed.activeAgentId : undefined;

  return {
    version: 1,
    target,
    route,
    message,
    rawMessage,
    clientId,
    ...(elementContext ? { elementContext } : {}),
    ...(attachments?.length ? { attachments } : {}),
    ...(mentionCandidates?.length ? { mentionCandidates } : {}),
    ...(activeAgentId ? { activeAgentId } : {}),
  };
}

export function parsePersistedResult(resultJson: string): ConversationServiceSendResult {
  try {
    const value: unknown = JSON.parse(resultJson);
    if (!isRecord(value) || !isConversationTarget(value.conversation) || !isDeliveryResult(value.raw)) {
      throw new Error('Invalid stored conversation receipt.');
    }
    if (
      value.receiptVersion !== undefined
      && value.receiptVersion !== CONVERSATION_RECEIPT_VERSION
    ) {
      throw new Error('Unsupported stored conversation receipt version.');
    }
    if (
      value.conversationId !== value.conversation.id
      || typeof value.clientId !== 'string'
      || (value.messageId !== undefined && typeof value.messageId !== 'string')
      || value.backend !== value.conversation.backend
      || value.kind !== value.conversation.kind
      || !isDeliveryStatus(value.status)
      || !Array.isArray(value.mentionDeliveries)
      || !value.mentionDeliveries.every(isMentionDelivery)
    ) {
      throw new Error('Inconsistent stored conversation receipt.');
    }
    const attachments = value.attachments === undefined
      ? undefined
      : parseAttachments(value.attachments);
    return {
      receiptVersion: CONVERSATION_RECEIPT_VERSION,
      conversation: value.conversation,
      conversationId: value.conversation.id,
      clientId: value.clientId as ClientId,
      backend: value.conversation.backend,
      kind: value.conversation.kind,
      status: value.status,
      ...(typeof value.messageId === 'string' ? { messageId: value.messageId as MessageId } : {}),
      raw: value.raw,
      mentionDeliveries: value.mentionDeliveries,
      ...(attachments?.length ? { attachments } : {}),
    };
  } catch (error: unknown) {
    throw new ConversationServiceError(
      'persistence_corrupt',
      `The stored conversation receipt is unreadable: ${errorMessage(error)}`,
    );
  }
}

function normalizeMessage(message: string, elementContext?: ConversationElementContext): string {
  const trimmed = message.trim();
  const normalized = trimmed || (elementContext ? DEFAULT_ELEMENT_INSPECTION_PROMPT : '');
  if (!normalized) {
    throw new ConversationServiceError('empty_message', 'A message or an element context is required.');
  }
  if (normalized.length > MAX_CONVERSATION_MESSAGE_LENGTH) {
    throw new ConversationServiceError(
      'message_too_large',
      `Conversation messages are limited to ${MAX_CONVERSATION_MESSAGE_LENGTH} characters.`,
    );
  }
  return normalized;
}

function idempotencyKey(key: ConversationSubmissionKey): string {
  return JSON.stringify([key.orgId, key.userId, key.clientId]);
}

function submissionFingerprint(input: SendConversationMessageInput & {
  readonly target: ConversationTarget;
  readonly message: string;
  readonly clientId: ClientId;
}): string {
  return JSON.stringify({
    target: input.target,
    message: input.message,
    elementContext: input.elementContext,
    attachments: (input.attachments ?? []).map(({ name, mimeType, size, uploadReceipt }) => [
      name,
      mimeType,
      size,
      uploadReceipt?.uploadId ?? null,
      uploadReceipt?.sha256 ?? null,
    ]),
    mentions: (input.mentionCandidates ?? []).map(({ sessionId, agentId }) => [sessionId, agentId]),
    activeAgentId: input.activeAgentId,
  });
}

function deliveryStatus(raw: DirectDeliveryResult | RoomSendResult): ConversationDeliveryStatus {
  if (!('assignments' in raw)) return raw.ok === false ? 'rejected' : directStatus(raw);
  const succeeded = raw.assignments.filter(({ ok }) => ok).length;
  if (succeeded === 0) return 'rejected';
  return succeeded === raw.assignments.length ? 'accepted' : 'partial';
}

function directStatus(raw: DirectDeliveryResult): ConversationDeliveryStatus {
  return raw.status === 'dispatched' ? 'dispatched' : 'accepted';
}

function directMessageId(raw: DirectDeliveryResult | RoomSendResult): MessageId | undefined {
  if ('assignments' in raw || !raw.messageId) return undefined;
  return raw.messageId as MessageId;
}

function deriveTargetFromHostResult(
  hostResult: unknown,
  key: ConversationSubmissionKey,
): ConversationTarget | null {
  if (!isRecord(hostResult)) return null;
  if (Array.isArray(hostResult.assignments) && typeof hostResult.groupId === 'string' && hostResult.groupId.trim()) {
    const memberSessionIds = Array.isArray(hostResult.recipients)
      ? hostResult.recipients.filter((id): id is SessionId => typeof id === 'string')
      : [];
    return {
      id: hostResult.groupId as ConversationId,
      orgId: key.orgId,
      backend: 'gateway',
      kind: 'channel',
      groupId: hostResult.groupId as GroupId,
      memberSessionIds,
    };
  }
  if (typeof hostResult.sessionId === 'string' && hostResult.sessionId.trim()) {
    return {
      id: hostResult.sessionId as ConversationId,
      orgId: key.orgId,
      backend: 'gateway',
      kind: 'direct',
      sessionId: hostResult.sessionId as SessionId,
    };
  }
  return null;
}

function normalizeHostDeliveryResult(
  hostResult: unknown,
  target: ConversationTarget,
): DirectDeliveryResult | RoomSendResult {
  if (!isRecord(hostResult)) {
    throw new Error('Host reconciliation returned a non-object delivery result.');
  }
  if (target.kind === 'channel' && target.deliveryPlane === 'conversation') {
    const ok = typeof hostResult.ok === 'boolean'
      ? hostResult.ok
      : hostResult.status !== 'rejected';
    const messageId = typeof hostResult.messageId === 'string' && hostResult.messageId.trim()
      ? hostResult.messageId
      : undefined;
    const status = typeof hostResult.status === 'string' && hostResult.status.trim()
      ? hostResult.status
      : ok ? 'accepted' : 'rejected';
    return {
      ok,
      sessionId: typeof hostResult.sessionId === 'string' && hostResult.sessionId.trim()
        ? hostResult.sessionId
        : target.id,
      ...(messageId ? { messageId } : {}),
      status,
    };
  }
  if (target.kind === 'channel') {
    const groupId = typeof hostResult.groupId === 'string' && hostResult.groupId.trim()
      ? (hostResult.groupId as GroupId)
      : target.groupId;
    const policy = hostResult.policy === 'everyone' || hostResult.policy === 'lead' || hostResult.policy === 'auto'
      ? hostResult.policy
      : 'everyone';
    const reason = typeof hostResult.reason === 'string' ? hostResult.reason : 'reconciled';
    const recipients = Array.isArray(hostResult.recipients)
      ? hostResult.recipients.filter((id): id is SessionId => typeof id === 'string')
      : target.memberSessionIds;
    if (!Array.isArray(hostResult.assignments)) {
      throw new Error('Room receipt from host is missing assignments.');
    }
    const assignments = hostResult.assignments.map((item) => {
      if (!isRecord(item) || typeof item.sessionId !== 'string' || typeof item.ok !== 'boolean') {
        throw new Error('Room receipt from host contains an invalid assignment.');
      }
      return {
        sessionId: item.sessionId as SessionId,
        ok: item.ok,
        ...(typeof item.error === 'string' ? { error: item.error } : {}),
      };
    });
    const turnId = (
      typeof hostResult.turnId === 'string' && hostResult.turnId.trim()
        ? hostResult.turnId
        : `turn_${Date.now()}`
    ) as RoomSendResult['turnId'];
    return {
      ...hostResult,
      turnId,
      groupId,
      policy,
      reason,
      recipients,
      assignments,
    } as RoomSendResult;
  }

  const sessionId = typeof hostResult.sessionId === 'string' && hostResult.sessionId.trim()
    ? hostResult.sessionId
    : target.sessionId;
  const ok = typeof hostResult.ok === 'boolean'
    ? hostResult.ok
    : hostResult.status !== 'rejected';
  return {
    ...hostResult,
    ok,
    sessionId,
    ...(typeof hostResult.messageId === 'string' ? { messageId: hostResult.messageId } : {}),
    ...(typeof hostResult.status === 'string' ? { status: hostResult.status } : {}),
  };
}

function normalizeTargetInput(
  value: unknown,
  fallbackKey?: ConversationSubmissionKey,
): ConversationTarget | null {
  if (!isRecord(value)) return null;
  const backend = value.backend === 'local' || value.backend === 'gateway' ? value.backend : null;
  const kind = value.kind === 'direct' || value.kind === 'channel' ? value.kind : null;
  if (!backend || !kind) return null;
  const orgId = typeof value.orgId === 'string' && value.orgId.trim()
    ? (value.orgId as ConversationTarget['orgId'])
    : fallbackKey?.orgId;
  if (!orgId) return null;
  const deliveryPlane = value.deliveryPlane === 'conversation' || value.deliveryPlane === 'room'
    ? value.deliveryPlane
    : undefined;

  if (kind === 'direct') {
    const sessionId = typeof value.sessionId === 'string' && value.sessionId.trim()
      ? value.sessionId
      : typeof value.id === 'string' && value.id.trim()
        ? value.id
        : '';
    if (!sessionId) return null;
    const id = typeof value.id === 'string' && value.id.trim() ? value.id : sessionId;
    return {
      id: id as ConversationId,
      orgId,
      backend,
      kind: 'direct',
      sessionId: sessionId as SessionId,
    };
  }

  const groupId = typeof value.groupId === 'string' && value.groupId.trim()
    ? value.groupId
    : typeof value.id === 'string' && value.id.trim()
      ? value.id
      : '';
  if (!groupId) return null;
  const id = typeof value.id === 'string' && value.id.trim() ? value.id : groupId;
  const memberSessionIds = Array.isArray(value.memberSessionIds)
    ? value.memberSessionIds.filter((entry): entry is SessionId => typeof entry === 'string' && entry.trim().length > 0)
    : [];
  return {
    id: id as ConversationId,
    orgId,
    backend,
    kind: 'channel',
    groupId: groupId as GroupId,
    memberSessionIds,
    ...(deliveryPlane ? { deliveryPlane } : {}),
  };
}

function parseRoute(value: unknown): ConversationDeliveryRoute {
  if (!isRecord(value) || typeof value.kind !== 'string') {
    throw new Error('Persisted delivery route must be an object with kind.');
  }
  if (value.kind === 'local' || value.kind === 'selected_direct' || value.kind === 'explicit_direct') {
    if (typeof value.sessionId !== 'string' || !value.sessionId.trim()) {
      throw new Error(`Persisted route ${value.kind} requires sessionId.`);
    }
    return { kind: value.kind, sessionId: value.sessionId as SessionId };
  }
  if (value.kind === 'selected_room' || value.kind === 'explicit_room') {
    if (typeof value.groupId !== 'string' || !value.groupId.trim()) {
      throw new Error(`Persisted route ${value.kind} requires groupId.`);
    }
    const memberSessionIds = Array.isArray(value.memberSessionIds)
      ? value.memberSessionIds.filter((entry): entry is SessionId => typeof entry === 'string')
      : [];
    return {
      kind: value.kind,
      groupId: value.groupId as GroupId,
      memberSessionIds,
    };
  }
  if (value.kind === 'conversation') {
    if (typeof value.conversationId !== 'string' || !value.conversationId.trim()) {
      throw new Error('Persisted route conversation requires conversationId.');
    }
    return {
      kind: 'conversation',
      conversationId: value.conversationId as ConversationId,
    };
  }
  throw new Error(`Unsupported persisted delivery route kind: ${value.kind}`);
}

function parseElementContext(value: unknown): ConversationElementContext {
  if (!isRecord(value) || typeof value.selector !== 'string' || typeof value.text !== 'string') {
    throw new Error('Invalid elementContext in persisted payload.');
  }
  return {
    selector: value.selector,
    text: value.text,
    ...(typeof value.outerHtml === 'string' ? { outerHtml: value.outerHtml } : {}),
  };
}

function parseAttachments(value: unknown): readonly ConversationAttachment[] {
  if (!Array.isArray(value)) {
    throw new Error('Attachments must be an array.');
  }
  return value.map((item) => {
    if (
      !isRecord(item)
      || typeof item.name !== 'string'
      || typeof item.mimeType !== 'string'
      || typeof item.size !== 'number'
    ) {
      throw new Error('Invalid conversation attachment record.');
    }
    let uploadReceipt: ConversationAttachmentUploadReceipt | undefined;
    if (item.uploadReceipt !== undefined) {
      const r = item.uploadReceipt;
      if (
        !isRecord(r)
        || typeof r.uploadId !== 'string'
        || typeof r.filePath !== 'string'
        || typeof r.byteSize !== 'number'
        || typeof r.sha256 !== 'string'
        || typeof r.mimeType !== 'string'
      ) {
        throw new Error('Invalid conversation attachment uploadReceipt.');
      }
      uploadReceipt = {
        uploadId: r.uploadId,
        filePath: r.filePath,
        byteSize: r.byteSize,
        sha256: r.sha256,
        mimeType: r.mimeType,
      };
    }
    return {
      name: item.name,
      mimeType: item.mimeType,
      size: item.size,
      ...(typeof item.textContent === 'string' ? { textContent: item.textContent } : {}),
      ...(uploadReceipt ? { uploadReceipt } : {}),
    };
  });
}

function parseMentionCandidates(value: unknown): readonly MessageRouteCandidate[] {
  if (!Array.isArray(value)) {
    throw new Error('mentionCandidates must be an array.');
  }
  return value.map((item) => {
    if (!isRecord(item) || typeof item.sessionId !== 'string') {
      throw new Error('Invalid mentionCandidate in persisted payload.');
    }
    return {
      sessionId: item.sessionId,
      ...(typeof item.agentId === 'string' ? { agentId: item.agentId } : {}),
      ...(typeof item.name === 'string' ? { name: item.name } : {}),
      ...(typeof item.role === 'string' ? { role: item.role } : {}),
    };
  });
}

function isConversationTarget(value: unknown): value is ConversationTarget {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.orgId !== 'string') return false;
  if (value.backend !== 'local' && value.backend !== 'gateway') return false;
  if (
    value.deliveryPlane !== undefined
    && value.deliveryPlane !== 'conversation'
    && value.deliveryPlane !== 'room'
  ) {
    return false;
  }
  if (value.kind === 'direct') return typeof value.sessionId === 'string';
  return value.kind === 'channel'
    && typeof value.groupId === 'string'
    && Array.isArray(value.memberSessionIds)
    && value.memberSessionIds.every((id) => typeof id === 'string');
}

function isDeliveryResult(value: unknown): value is DirectDeliveryResult | RoomSendResult {
  if (!isRecord(value)) return false;
  if (Array.isArray(value.assignments)) {
    return typeof value.groupId === 'string'
      && (value.policy === 'everyone' || value.policy === 'lead' || value.policy === 'auto')
      && typeof value.reason === 'string'
      && Array.isArray(value.recipients)
      && value.assignments.every((assignment) =>
        isRecord(assignment) && typeof assignment.sessionId === 'string' && typeof assignment.ok === 'boolean',
      );
  }
  return typeof value.ok === 'boolean' && typeof value.sessionId === 'string';
}

function isMentionDelivery(value: unknown): value is MentionDeliveryResult {
  return isRecord(value)
    && typeof value.agentId === 'string'
    && typeof value.ok === 'boolean'
    && (value.error === undefined || typeof value.error === 'string');
}

function isDeliveryStatus(value: unknown): value is ConversationDeliveryStatus {
  return value === 'accepted' || value === 'dispatched' || value === 'partial' || value === 'rejected';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
