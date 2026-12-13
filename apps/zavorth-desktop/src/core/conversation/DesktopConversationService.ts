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
  createGatewaySession,
  getSessionHistoryFromGateway,
  sendChatMessage,
  sendConversationMessageToGateway,
  sendMessageToGateway,
  sendRoomMessageToGateway,
} from '../gateway/GatewayStores.js';
import { getWorkspaceGatewayPort } from '../gateway/IWorkspaceGatewayPort.js';
import {
  setActiveSideQuery,
  type ActiveSideQuery,
} from '../workspace/previewOverlayStore.js';
import {
  deliverPromptToBot,
  dispatchPromptToSession,
} from '../session/SessionBus.js';
import {
  CONVERSATION_RECEIPT_VERSION,
  ConversationService,
  createConversationClientId,
  defaultRouteForTarget,
  normalizeConversationWireResult,
  serializeWireAttachments,
  toChatAttachments,
  type ConversationAttachmentUploadReceipt,
  type ConversationDeliveryPort,
  type ConversationServiceSendResult,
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

export interface SideQueryDeps {
  readonly createSession?: (title: string) => Promise<string>;
  readonly sendMessage?: (sessionId: string, content: string) => Promise<unknown>;
  readonly getHistory?: (sessionId: string) => Promise<unknown>;
  readonly deleteSession?: (sessionId: string) => Promise<void>;
  readonly pollIntervalMs?: number;
  readonly timeoutMs?: number;
}

export function parseSideQueryCommand(message: string): string | null {
  const trimmed = String(message || '').trim();
  if (!/^\/btw(?:\s|$)/.test(trimmed)) return null;
  return trimmed.slice(4).trim();
}

export function extractLatestAssistantText(history: unknown): string {
  const arrays: unknown[][] = [];
  collectMessageArrays(history, arrays, 0);
  for (let a = arrays.length - 1; a >= 0; a -= 1) {
    const messages = arrays[a];
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const text = assistantMessageText(messages[i]);
      if (text) return text;
    }
  }
  return '';
}

function collectMessageArrays(value: unknown, out: unknown[][], depth: number): void {
  if (!value || typeof value !== 'object' || depth > 5) return;
  if (Array.isArray(value)) {
    out.push(value);
    return;
  }
  for (const entry of Object.values(value as Record<string, unknown>)) {
    if (Array.isArray(entry)) out.push(entry);
    else if (entry && typeof entry === 'object') collectMessageArrays(entry, out, depth + 1);
  }
}

function assistantMessageText(message: unknown): string {
  if (!message || typeof message !== 'object') return '';
  const record = message as Record<string, unknown>;
  if (String(record.role || '') !== 'assistant') return '';
  if (typeof record.content === 'string') return record.content.trim();
  if (Array.isArray(record.content)) {
    return record.content
      .map((part) => (part && typeof part === 'object' && typeof (part as Record<string, unknown>).text === 'string'
        ? String((part as Record<string, unknown>).text)
        : ''))
      .join('')
      .trim();
  }
  return '';
}

export async function askSideQuery(rawQuestion: string, deps: SideQueryDeps = {}): Promise<ActiveSideQuery> {
  const question = String(rawQuestion || '').trim();
  const id = `side-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  if (!question) {
    const failed: ActiveSideQuery = { id, query: '', answer: '', status: 'error', error: 'Ask a question after /btw.' };
    setActiveSideQuery(failed);
    return failed;
  }
  setActiveSideQuery({ id, query: question, answer: '', status: 'loading' });

  const createSession = deps.createSession ?? ((title: string) => createGatewaySession(title));
  const sendMessage = deps.sendMessage ?? ((sessionId: string, content: string) => sendMessageToGateway(sessionId, content));
  const getHistory = deps.getHistory ?? ((sessionId: string) => getSessionHistoryFromGateway(sessionId, 20));
  const deleteSession = deps.deleteSession ?? (async (sessionId: string) => {
    await getWorkspaceGatewayPort().deleteSession?.(sessionId);
  });
  const pollIntervalMs = deps.pollIntervalMs ?? 1000;
  const timeoutMs = deps.timeoutMs ?? 120_000;

  let ephemeralSessionId: string | null = null;
  try {
    ephemeralSessionId = await createSession('Side query');
    await sendMessage(ephemeralSessionId, question);
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const answer = extractLatestAssistantText(await getHistory(ephemeralSessionId));
      if (answer) {
        const ready: ActiveSideQuery = { id, query: question, answer, status: 'ready' };
        setActiveSideQuery(ready);
        return ready;
      }
      if (Date.now() >= deadline) {
        throw new Error('Side query timed out waiting for the answer.');
      }
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  } catch (error: unknown) {
    const failed: ActiveSideQuery = {
      id,
      query: question,
      answer: '',
      status: 'error',
      error: error instanceof Error ? error.message : String(error),
    };
    setActiveSideQuery(failed);
    return failed;
  } finally {
    if (ephemeralSessionId) {
      try {
        await deleteSession(ephemeralSessionId);
      } catch (error) {
        // Ephemeral cleanup is best effort; the side session is not in the main transcript.
        rendererLogger.debug('Best-effort ephemeral side-session cleanup failed', error);
      }
    }
  }
}

export function sendConversationMessage(input: SendConversationMessageInput) {
  const sideQuestion = parseSideQueryCommand(input.message);
  if (sideQuestion !== null) {
    const target = input.target ?? selectedConversationStore.get();
    if (target) {
      void askSideQuery(sideQuestion).catch(() => undefined);
      const result: ConversationServiceSendResult = {
        receiptVersion: CONVERSATION_RECEIPT_VERSION,
        conversation: target,
        conversationId: target.id,
        clientId: input.clientId ?? createConversationClientId(),
        backend: target.backend,
        kind: target.kind,
        status: 'accepted',
        raw: { ok: true, sessionId: target.kind === 'direct' ? target.sessionId : target.id, status: 'accepted' },
        mentionDeliveries: [],
      };
      return Promise.resolve(result);
    }
  }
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
