import { desktopConversationPersistence } from './DesktopConversationPersistence.js';
import type {
  ConversationSubmissionKey,
  ConversationTarget,
  GatewayClient,
  RoomSendResult,
  SessionSendResult,
} from '@zavorth/gateway-client-core';
import { AuthorizationService } from '../authorization/AuthorizationService.js';
import {
  sendChatMessage,
  sendConversationMessageToGateway,
  sendMessageToGateway,
  sendRoomMessageToGateway,
} from '../gateway/GatewayStores.js';
import {
  deliverPromptToBot,
  dispatchPromptToSession,
} from '../session/SessionBus.js';
import {
  ConversationService,
  defaultRouteForTarget,
  normalizeConversationWireResult,
  serializeWireAttachments,
  toChatAttachments,
  type ConversationAttachmentUploadReceipt,
  type ConversationDeliveryPort,
  type ConversationDeliveryRoute,
  type ConversationPlaneDeliveryInput,
  type DirectDeliveryInput,
  type DirectDeliveryResult,
  type RoomDeliveryInput,
  type SendConversationMessageInput,
} from './ConversationService.js';
import {
  LOCAL_USER_ID,
  PERSONAL_ORG_ID,
  selectedConversationStore,
} from './ConversationStore.js';
import { rendererLogger } from '../logging/rendererLogger.js';

export type OutboxNeedsReconciliationSubscriber = (key: ConversationSubmissionKey) => void;

const outboxNeedsReconciliationSubscribers = new Set<OutboxNeedsReconciliationSubscriber>();

export function subscribeOutboxNeedsReconciliation(
  listener: OutboxNeedsReconciliationSubscriber,
): () => void {
  outboxNeedsReconciliationSubscribers.add(listener);
  return () => {
    outboxNeedsReconciliationSubscribers.delete(listener);
  };
}

export type UploadTransportClient = Pick<
  GatewayClient,
  'startUpload' | 'sendUploadChunk' | 'completeUpload' | 'cancelUpload'
>;

const DEFAULT_MAX_UPLOAD_CHUNK_BYTES = 65_536;

export function encodeBytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Streams a non-inline binary attachment to the host over `upload.start` ->
 * `upload.chunk` -> `upload.complete` and returns a durable upload receipt.
 */
export async function uploadAttachmentToGateway(
  client: UploadTransportClient,
  input: {
    readonly name: string;
    readonly mimeType: string;
    readonly bytes: Uint8Array;
    readonly sessionId?: string;
  },
): Promise<ConversationAttachmentUploadReceipt> {
  const start = await client.startUpload({
    name: input.name,
    mimeType: input.mimeType || 'application/octet-stream',
    totalBytes: input.bytes.byteLength,
    ...(input.sessionId ? { sessionId: input.sessionId } : {}),
  });

  const maxChunkBytes = Number.isInteger(start.maxChunkBytes) && start.maxChunkBytes > 0
    ? start.maxChunkBytes
    : DEFAULT_MAX_UPLOAD_CHUNK_BYTES;

  try {
    for (let offset = 0; offset < input.bytes.byteLength; offset += maxChunkBytes) {
      const slice = input.bytes.subarray(offset, Math.min(input.bytes.byteLength, offset + maxChunkBytes));
      await client.sendUploadChunk({
        uploadId: start.uploadId,
        chunkBase64: encodeBytesToBase64(slice),
      });
    }

    const completed = await client.completeUpload({ uploadId: start.uploadId });
    if (!completed.ok) {
      throw new Error(`Upload "${input.name}" did not complete cleanly on host.`);
    }
    return {
      uploadId: completed.uploadId,
      filePath: completed.filePath,
      byteSize: completed.byteSize,
      sha256: completed.sha256,
      mimeType: completed.mimeType || input.mimeType,
    };
  } catch (error: unknown) {
    try {
      await client.cancelUpload({ uploadId: start.uploadId });
    } catch (cancelError: unknown) {
      rendererLogger.warn('[DesktopConversationService] Failed to cancel aborted upload:', cancelError);
    }
    throw error;
  }
}

const authorization = new AuthorizationService({
  actor: {
    userId: LOCAL_USER_ID,
    orgId: PERSONAL_ORG_ID,
    role: 'owner',
  },
  resolveConversation: (target) => target.kind === 'direct'
    ? {
        orgId: target.orgId,
        kind: 'direct',
        participantIds: [LOCAL_USER_ID],
      }
    : {
        orgId: target.orgId,
        kind: 'channel',
        visibility: 'private',
        memberIds: [LOCAL_USER_ID],
      },
});

const delivery: ConversationDeliveryPort = {
  resolveRoute: (target) => defaultRouteForTarget(target, selectedConversationStore.get()),
  sendDirect,
  sendRoom,
  sendConversation,
  deliverMention: async ({ agentId, message }) => {
    await deliverPromptToBot(agentId, message);
  },
};

export const desktopConversationService = new ConversationService({
  delivery,
  authorization,
  persistence: desktopConversationPersistence,
  onNeedsReconciliation: (key) => {
    for (const listener of outboxNeedsReconciliationSubscribers) {
      listener(key);
    }
  },
});

export function sendConversationMessage(input: SendConversationMessageInput) {
  return desktopConversationService.send(input);
}

export function isSelectedConversationTarget(target: ConversationTarget): boolean {
  const selected = selectedConversationStore.get();
  return selected?.id === target.id && selected.kind === target.kind && selected.backend === target.backend;
}

async function sendDirect(input: DirectDeliveryInput): Promise<DirectDeliveryResult> {
  const route: ConversationDeliveryRoute =
    input.route ?? defaultRouteForTarget(input.target, selectedConversationStore.get());

  if (route.kind === 'local' || input.target.backend === 'local') {
    const dispatched = await dispatchPromptToSession(
      input.target.sessionId,
      input.message,
      input.elementContext,
      toChatAttachments(input.attachments),
    );
    if (dispatched && !dispatched.ok) {
      rendererLogger.warn(
        `[DesktopConversationService] Local dispatch rejected (sessionId=${input.target.sessionId}):`,
        dispatched.error ?? dispatched.status,
      );
      return {
        ok: false,
        sessionId: input.target.sessionId,
        status: 'rejected',
      };
    }
    return {
      ok: true,
      sessionId: input.target.sessionId,
      status: 'accepted',
    };
  }

  const wireAttachments = toChatAttachments(input.attachments);
  const useSelected = route.kind === 'selected_direct' && isSelectedConversationTarget(input.target);
  const result = useSelected
    ? await sendChatMessage(input.message, wireAttachments)
    : await sendMessageToGateway(input.target.sessionId, input.message, wireAttachments);
  return directResult(result, input.target.sessionId);
}

async function sendRoom(input: RoomDeliveryInput): Promise<RoomSendResult> {
  const route: ConversationDeliveryRoute =
    input.route ?? defaultRouteForTarget(input.target, selectedConversationStore.get());
  const wireAttachments = toChatAttachments(input.attachments);
  const useSelected = route.kind === 'selected_room' && isSelectedConversationTarget(input.target);
  const result = useSelected
    ? await sendChatMessage(input.message, wireAttachments)
    : await sendRoomMessageToGateway(input.target.groupId, input.message, wireAttachments);
  if (isSessionResultArray(result) || 'ok' in result) {
    throw new Error(`The selected conversation changed while sending to room "${input.target.groupId}".`);
  }
  return result;
}

async function sendConversation(
  input: ConversationPlaneDeliveryInput,
): Promise<DirectDeliveryResult> {
  const wireAttachments = serializeWireAttachments(input.attachments);
  const result = await sendConversationMessageToGateway({
    conversationId: input.target.id,
    clientId: input.clientId,
    body: input.message,
    ...(wireAttachments ? { attachments: wireAttachments } : {}),
  });
  return normalizeConversationWireResult(input.target.id, result);
}

function directResult(
  result: SessionSendResult | RoomSendResult | readonly SessionSendResult[],
  sessionId: string,
): DirectDeliveryResult {
  if (isSessionResultArray(result)) {
    return result[0] ?? { ok: false, sessionId, status: 'rejected' };
  }
  if ('assignments' in result) {
    throw new Error(`The selected conversation changed while sending to session "${sessionId}".`);
  }
  return result;
}

function isSessionResultArray(
  result: SessionSendResult | RoomSendResult | readonly SessionSendResult[],
): result is readonly SessionSendResult[] {
  return Array.isArray(result);
}
