import type {
  ConversationHistoryCursor,
  ConversationHistoryPage,
  ConversationId,
  ConversationPersistencePort,
  Message,
  OrgId,
} from '@zavorth/gateway-client-core';

export const DEFAULT_HISTORY_PAGE_SIZE = 1_000;
export const MAX_HISTORY_PAGE_SIZE = 5_000;

export interface ConversationHistoryState {
  readonly orgId: OrgId | null;
  readonly channelId: ConversationId | null;
  readonly messages: readonly Message[];
  readonly hasMore: boolean;
  readonly nextBefore: ConversationHistoryCursor | null;
  readonly loading: boolean;
  readonly error: string | null;
}

export async function* iterateConversationHistoryBatches(
  persistence: Pick<ConversationPersistencePort, 'listMessagesPage'>,
  query: {
    readonly orgId: OrgId;
    readonly channelId: ConversationId;
    readonly batchSize?: number;
    readonly signal?: AbortSignal;
  },
): AsyncGenerator<ConversationHistoryPage, void, void> {
  const limit = clampPageSize(query.batchSize);
  let before: ConversationHistoryCursor | undefined;
  let previousCursorKey: string | null = null;

  while (true) {
    if (query.signal?.aborted) return;
    const page = await persistence.listMessagesPage({
      orgId: query.orgId,
      channelId: query.channelId,
      limit,
      ...(before ? { before } : {}),
    });
    if (query.signal?.aborted) return;
    if (page.messages.length > 0) {
      yield page;
    }
    if (!page.hasMore || !page.nextBefore) return;
    const cursorKey = `${page.nextBefore.createdAt}:${page.nextBefore.id}`;
    if (cursorKey === previousCursorKey) {
      throw new Error('Conversation history pagination cursor did not advance.');
    }
    previousCursorKey = cursorKey;
    before = page.nextBefore;
  }
}

/**
 * Loads paginated conversation history with generation-epoch and AbortController
 * protection so switching conversations discards stale out-of-order pages.
 */
export class ConversationHistoryLoader {
  readonly #persistence: Pick<ConversationPersistencePort, 'listMessagesPage'>;
  readonly #pageSize: number;
  #epoch = 0;
  #controller: AbortController | null = null;
  #state: ConversationHistoryState = {
    orgId: null,
    channelId: null,
    messages: [],
    hasMore: false,
    nextBefore: null,
    loading: false,
    error: null,
  };

  constructor(
    persistence: Pick<ConversationPersistencePort, 'listMessagesPage'>,
    pageSize = DEFAULT_HISTORY_PAGE_SIZE,
  ) {
    this.#persistence = persistence;
    this.#pageSize = clampPageSize(pageSize);
  }

  get state(): ConversationHistoryState {
    return this.#state;
  }

  cancel(): void {
    this.#epoch += 1;
    this.#controller?.abort();
    this.#controller = null;
    if (this.#state.loading) {
      this.#state = { ...this.#state, loading: false };
    }
  }

  async openConversation(orgId: OrgId, channelId: ConversationId): Promise<ConversationHistoryState> {
    this.cancel();
    const epoch = this.#epoch;
    const controller = new AbortController();
    this.#controller = controller;
    this.#state = {
      orgId,
      channelId,
      messages: [],
      hasMore: false,
      nextBefore: null,
      loading: true,
      error: null,
    };

    try {
      const page = await this.#persistence.listMessagesPage({
        orgId,
        channelId,
        limit: this.#pageSize,
      });
      if (this.#isStale(epoch, controller.signal, orgId, channelId)) {
        return this.#state;
      }
      this.#state = {
        orgId,
        channelId,
        messages: page.messages,
        hasMore: page.hasMore,
        nextBefore: page.nextBefore,
        loading: false,
        error: null,
      };
      return this.#state;
    } catch (error: unknown) {
      if (this.#isStale(epoch, controller.signal, orgId, channelId)) {
        return this.#state;
      }
      this.#state = {
        ...this.#state,
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      };
      return this.#state;
    }
  }

  async loadOlder(): Promise<ConversationHistoryState> {
    const { orgId, channelId, hasMore, nextBefore, loading } = this.#state;
    if (!orgId || !channelId || !hasMore || !nextBefore || loading) {
      return this.#state;
    }
    const epoch = this.#epoch;
    const controller = this.#controller ?? new AbortController();
    this.#controller = controller;
    this.#state = { ...this.#state, loading: true, error: null };

    try {
      const page = await this.#persistence.listMessagesPage({
        orgId,
        channelId,
        limit: this.#pageSize,
        before: nextBefore,
      });
      if (this.#isStale(epoch, controller.signal, orgId, channelId)) {
        return this.#state;
      }
      const existingIds = new Set(this.#state.messages.map((message) => message.id));
      const olderUnique = page.messages.filter((message) => !existingIds.has(message.id));
      this.#state = {
        orgId,
        channelId,
        messages: [...olderUnique, ...this.#state.messages],
        hasMore: page.hasMore,
        nextBefore: page.nextBefore,
        loading: false,
        error: null,
      };
      return this.#state;
    } catch (error: unknown) {
      if (this.#isStale(epoch, controller.signal, orgId, channelId)) {
        return this.#state;
      }
      this.#state = {
        ...this.#state,
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      };
      return this.#state;
    }
  }

  #isStale(
    epoch: number,
    signal: AbortSignal,
    orgId: OrgId,
    channelId: ConversationId,
  ): boolean {
    return (
      epoch !== this.#epoch
      || signal.aborted
      || this.#state.orgId !== orgId
      || this.#state.channelId !== channelId
    );
  }
}

function clampPageSize(value: number | undefined): number {
  if (value === undefined) return DEFAULT_HISTORY_PAGE_SIZE;
  if (!Number.isInteger(value) || value < 1 || value > MAX_HISTORY_PAGE_SIZE) {
    throw new Error(`History page size must be an integer between 1 and ${MAX_HISTORY_PAGE_SIZE}.`);
  }
  return value;
}
