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
  toChatAttachments,
  type ConversationAttachmentUploadReceipt,
  type ConversationDeliveryPort,
  type ConversationDeliveryRoute,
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
function throwIfUploadCanceled(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new Error('companion.turnCanceled');
  }
}

function raceUploadWithAbort<T>(operation: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return operation;
  if (signal.aborted) {
    return Promise.reject(new Error('companion.turnCanceled'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error('companion.turnCanceled'));
    signal.addEventListener('abort', onAbort, { once: true });
    operation.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

export async function uploadAttachmentToGateway(
  client: UploadTransportClient,
  input: {
    readonly name: string;
    readonly mimeType: string;
    readonly bytes: Uint8Array;
    readonly sessionId?: string;
    readonly signal?: AbortSignal;
  },
): Promise<ConversationAttachmentUploadReceipt> {
  let uploadId: string | null = null;

  try {
    throwIfUploadCanceled(input.signal);
    const start = await client.startUpload({
      name: input.name,
      mimeType: input.mimeType || 'application/octet-stream',
      totalBytes: input.bytes.byteLength,
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    });
    uploadId = start.uploadId;
    throwIfUploadCanceled(input.signal);

    const maxChunkBytes = Number.isInteger(start.maxChunkBytes) && start.maxChunkBytes > 0
      ? start.maxChunkBytes
      : DEFAULT_MAX_UPLOAD_CHUNK_BYTES;

    for (let offset = 0; offset < input.bytes.byteLength; offset += maxChunkBytes) {
      const slice = input.bytes.subarray(offset, Math.min(input.bytes.byteLength, offset + maxChunkBytes));
      await raceUploadWithAbort(
        client.sendUploadChunk({
          uploadId: start.uploadId,
          chunkBase64: encodeBytesToBase64(slice),
        }),
        input.signal,
      );
    }

    throwIfUploadCanceled(input.signal);
    const completed = await client.completeUpload({ uploadId: start.uploadId });
    if (!completed.ok) {
      throw new Error(`Upload "${input.name}" did not complete cleanly on host.`);
    }
    throwIfUploadCanceled(input.signal);
    return {
      uploadId: completed.uploadId,
      filePath: completed.filePath,
      byteSize: completed.byteSize,
      sha256: completed.sha256,
      mimeType: completed.mimeType || input.mimeType,
    };
  } catch (error: unknown) {
    if (uploadId) {
      try {
        await client.cancelUpload({ uploadId });
      } catch (cancelError: unknown) {
        console.warn('[DesktopConversationService] Failed to cancel aborted upload:', cancelError);
      }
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
    await dispatchPromptToSession(
      input.target.sessionId,
      input.message,
      input.elementContext,
      toChatAttachments(input.attachments),
    );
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
