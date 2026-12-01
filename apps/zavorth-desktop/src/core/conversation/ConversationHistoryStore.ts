import { atom } from 'nanostores';
import type {
  ConversationHistoryCursor,
  ConversationHistoryPage,
  ConversationId,
  ConversationPersistencePort,
  OrgId,
} from '@zavorth/gateway-client-core';
import { desktopConversationPersistence } from './DesktopConversationPersistence.js';

export interface ConversationHistoryTarget {
  readonly orgId: OrgId;
  readonly id: ConversationId;
}

export interface ConversationHistoryViewState {
  readonly hasMore: boolean;
  readonly nextBefore: ConversationHistoryCursor | null;
  readonly loading: boolean;
  readonly error: string | null;
}

type HistoryPersistence = Pick<ConversationPersistencePort, 'listMessagesPage'>;

export const conversationHistoryStore = atom<Readonly<Record<string, ConversationHistoryViewState>>>({});

const versions = new Map<string, number>();
const pendingLoads = new Map<string, Promise<ConversationHistoryPage | null>>();

export function conversationHistoryKey(target: ConversationHistoryTarget): string {
  return JSON.stringify([target.orgId, target.id]);
}

export function recordConversationHistoryPage(
  target: ConversationHistoryTarget,
  page: Pick<ConversationHistoryPage, 'hasMore' | 'nextBefore'>,
): void {
  const key = conversationHistoryKey(target);
  versions.set(key, (versions.get(key) ?? 0) + 1);
  updateHistory(key, () => ({
    hasMore: page.hasMore,
    nextBefore: page.nextBefore,
    loading: false,
    error: null,
  }));
}

export function clearConversationHistory(target: ConversationHistoryTarget): void {
  const key = conversationHistoryKey(target);
  versions.set(key, (versions.get(key) ?? 0) + 1);
  const current = conversationHistoryStore.get();
  const next = { ...current };
  delete next[key];
  conversationHistoryStore.set(next);
}

export function resetConversationHistoryStore(): void {
  for (const key of Object.keys(conversationHistoryStore.get())) {
    versions.set(key, (versions.get(key) ?? 0) + 1);
  }
  pendingLoads.clear();
  conversationHistoryStore.set({});
}

export function loadOlderConversationHistory(
  target: ConversationHistoryTarget,
  persistence: HistoryPersistence | undefined = desktopConversationPersistence,
): Promise<ConversationHistoryPage | null> {
  const key = conversationHistoryKey(target);
  const pending = pendingLoads.get(key);
  if (pending) return pending;

  const current = conversationHistoryStore.get()[key];
  if (!persistence || !current?.hasMore || !current.nextBefore || current.loading) {
    return Promise.resolve(null);
  }

  const version = versions.get(key) ?? 0;
  const before = current.nextBefore;
  updateHistory(key, (state) => ({ ...state, loading: true, error: null }));
  const operation = loadPage();

  async function loadPage(): Promise<ConversationHistoryPage | null> {
    try {
      const page = await persistence!.listMessagesPage({
        orgId: target.orgId,
        channelId: target.id,
        limit: 1_000,
        before,
      });
      if (versions.get(key) !== version) return null;
      updateHistory(key, (state) => ({
        ...state,
        hasMore: page.hasMore,
        nextBefore: page.nextBefore,
        loading: false,
        error: null,
      }));
      return page;
    } catch (error: unknown) {
      if (versions.get(key) === version) {
        updateHistory(key, (state) => ({
          ...state,
          loading: false,
          error: error instanceof Error ? error.message : String(error),
        }));
      }
      return null;
    } finally {
      if (pendingLoads.get(key) === operation) pendingLoads.delete(key);
    }
  }

  pendingLoads.set(key, operation);
  return operation;
}

function updateHistory(
  key: string,
  update: (state: ConversationHistoryViewState) => ConversationHistoryViewState,
): void {
  const current = conversationHistoryStore.get();
  const previous = current[key] ?? {
    hasMore: false,
    nextBefore: null,
    loading: false,
    error: null,
  };
  conversationHistoryStore.set({ ...current, [key]: update(previous) });
}
