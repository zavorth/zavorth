import {
  ZavorthOutboxStorageService,
  hasStoredComposerDraftInput as checkDraftInput,
  clearStoredComposerDraftInput as clearDraftInputs,
  parseStoredChatOutboxScope as parseScope,
  applyStoredChatOutboxScope as applyScope,
  type ChatComposerScope,
} from "../../domains/chat/storage/ZavorthOutboxStorageService.ts";
import { resolveUiConversationIdentity, hasUiSessionDefaults } from "../sessions/session-key.ts";
import { storedChatOutboxScopeKey, type ComposerStorageTarget, type StoredChatOutboxScope } from "./outbox-store-scope.ts";
import { readOfflineStorageScope } from "../../app/boot-record.ts";
import type { StoredComposerState } from "./outbox-store-codec.ts";
import type { ChatQueueItem } from "./chat-types.ts";

export type { StoredComposerRecovery, StoredComposerState } from "./outbox-store-codec.ts";
export { storedChatOutboxScopeKey } from "./outbox-store-scope.ts";
export type { ChatComposerScope };

export const hasStoredComposerDraftInput = checkDraftInput;
export const clearStoredComposerDraftInput = clearDraftInputs;
export const parseStoredChatOutboxScope = parseScope;
export const applyStoredChatOutboxScope = applyScope;

export function notifyDraftPresence(
  before: Parameters<typeof hasStoredComposerDraftInput>[0],
  after: Parameters<typeof hasStoredComposerDraftInput>[0],
): void {
  if (hasStoredComposerDraftInput(before) !== hasStoredComposerDraftInput(after)) {
    notifyStoredChatOutboxChanges();
  }
}

export function subscribeStoredChatOutboxChanges(listener: () => void): () => void {
  return ZavorthOutboxStorageService.subscribe(listener);
}

export function notifyStoredChatOutboxChanges(): void {
  ZavorthOutboxStorageService.notify();
}

export function storageTargetForGateway(gatewayUrl: string | null | undefined, recoveryScope?: string): ComposerStorageTarget {
  return ZavorthOutboxStorageService.computeTargetDescriptors(gatewayUrl, recoveryScope);
}

export function storageTargetForComposer(state: ChatComposerScope): ComposerStorageTarget {
  const scopeToken = readOfflineStorageScope(state);
  return {
    ...storageTargetForGateway(state.settings?.gatewayUrl, scopeToken),
    unavailable: Boolean(state.client && !scopeToken),
  };
}

export function resolvePendingComposerSessions(store: StoredComposerState, state: ChatComposerScope): boolean {
  let migrated = false;
  for (const [key, pending] of Object.entries(store.sessions)) {
    if (!pending.awaitingDefaults || !hasUiSessionDefaults(state)) {
      continue;
    }
    const source = parseStoredChatOutboxScope(key);
    if (!source) {
      continue;
    }
    const resolved = resolveUiConversationIdentity(state, source.sessionKey, source.agentId);
    const nextKey = storedChatOutboxScopeKey(resolved);
    const { awaitingDefaults: _, ...session } = pending;
    const destination = store.sessions[nextKey];

    if (nextKey !== key && destination) {
      const existingIds = new Set(destination.queue?.map((item) => item.id));
      const conflict = session.queue?.some((item) => existingIds.has(item.id));
      const sourceNewer = (session.draftRevision ?? 0) > (destination.draftRevision ?? 0);
      if (conflict || (hasStoredComposerDraftInput(session) && !sourceNewer)) {
        ZavorthOutboxStorageService.quarantineRecoverySegment(store, `pending:${key}`, 4, key, session);
      } else {
        const draftOwner = sourceNewer ? session : destination;
        store.sessions[nextKey] = {
          ...draftOwner,
          queue: [
            ...(destination.queue ?? []),
            ...(session.queue ?? []).map((item) => applyStoredChatOutboxScope(item, resolved)),
          ],
          updatedAt: Math.max(session.updatedAt, destination.updatedAt),
        };
      }
    } else {
      store.sessions[nextKey] = {
        ...session,
        ...(session.queue
          ? { queue: session.queue.map((item) => applyStoredChatOutboxScope(item, resolved)) }
          : {}),
      };
    }
    if (nextKey !== key) {
      delete store.sessions[key];
    }
    migrated = true;
  }
  return migrated;
}

export function captureChatOutboxAdmission(state: ChatComposerScope, sessionKey: string, agentId?: string) {
  return {
    owner: readOfflineStorageScope(state),
    gatewayOwner: storageTargetForGateway(state.settings?.gatewayUrl).gatewayOwner,
    scope: resolveUiConversationIdentity(state, sessionKey, agentId),
    awaitingDefaults: !hasUiSessionDefaults(state),
  };
}

export function chatOutboxDeliveryKey(host: ChatComposerScope, scope: StoredChatOutboxScope, runId = ""): string {
  return (
    JSON.stringify([
      host.settings?.gatewayUrl,
      host.client?.recoveryScope,
      storedChatOutboxScopeKey(scope),
    ]) + runId
  );
}

export function readStoredOutboxStore(storage: Storage, target: ComposerStorageTarget): StoredComposerState {
  return ZavorthOutboxStorageService.loadStoreSnapshot(storage, target);
}

export function readProjectedOutboxStore(storage: Storage, target: ComposerStorageTarget): StoredComposerState {
  return ZavorthOutboxStorageService.loadStoreSnapshot(storage, target);
}

export function writeStoredOutboxStore(
  storage: Storage,
  target: ComposerStorageTarget,
  store: StoredComposerState,
  options: { requiredSessionKey?: string; beforeCommit?: () => void } = {},
): void {
  ZavorthOutboxStorageService.commitStoreSnapshot(storage, target, store, options);
}
