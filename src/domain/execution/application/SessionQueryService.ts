export interface QueryableSessionMessage {
  readonly role: 'system' | 'user' | 'assistant' | 'tool';
  readonly content: string;
  readonly toolName?: string;
  readonly timestampMs?: number;
}

export interface QueryableSessionRecord {
  readonly sessionId: string;
  readonly title: string;
  readonly model?: string;
  readonly status?: 'active' | 'archived' | 'failed' | 'completed';
  readonly updatedAtMs: number;
  readonly totalTokens?: number;
  readonly costUsd?: number;
  readonly messages: readonly QueryableSessionMessage[];
}

export interface SessionQueryFilter {
  readonly text?: string;
  readonly model?: string;
  readonly status?: QueryableSessionRecord['status'];
  readonly toolName?: string;
  readonly minTokens?: number;
  readonly updatedAfterMs?: number;
  readonly updatedBeforeMs?: number;
  readonly sortBy?: 'updatedAt' | 'tokens' | 'cost';
  readonly sortOrder?: 'asc' | 'desc';
  readonly offset?: number;
  readonly limit?: number;
}

export interface SessionQueryMatch {
  readonly sessionId: string;
  readonly title: string;
  readonly model?: string;
  readonly status?: QueryableSessionRecord['status'];
  readonly updatedAtMs: number;
  readonly totalTokens: number;
  readonly costUsd: number;
  readonly messageCount: number;
  readonly matchedSnippet?: string;
}

export interface SessionQueryResult {
  readonly totalMatched: number;
  readonly offset: number;
  readonly limit: number;
  readonly items: readonly SessionQueryMatch[];
}

/**
 * Structured, deterministic query and aggregation service over session
 * transcripts, tool invocations, models, and token/cost budgets.
 */
export class SessionQueryService {
  public query(
    sessions: readonly QueryableSessionRecord[],
    filter: SessionQueryFilter = {},
  ): SessionQueryResult {
    const textNeedle = filter.text?.trim().toLowerCase() ?? '';
    const modelNeedle = filter.model?.trim().toLowerCase() ?? '';
    const toolNeedle = filter.toolName?.trim().toLowerCase() ?? '';
    const offset = Math.max(0, filter.offset ?? 0);
    const limit = Math.min(200, Math.max(1, filter.limit ?? 50));

    const matched: SessionQueryMatch[] = [];

    for (const session of sessions) {
      if (filter.status && session.status !== filter.status) continue;
      if (modelNeedle && (session.model ?? '').toLowerCase() !== modelNeedle) continue;
      if (typeof filter.minTokens === 'number' && (session.totalTokens ?? 0) < filter.minTokens) continue;
      if (typeof filter.updatedAfterMs === 'number' && session.updatedAtMs < filter.updatedAfterMs) continue;
      if (typeof filter.updatedBeforeMs === 'number' && session.updatedAtMs > filter.updatedBeforeMs) continue;

      if (toolNeedle) {
        const usedTool = session.messages.some(
          (m) => (m.toolName ?? '').toLowerCase() === toolNeedle,
        );
        if (!usedTool) continue;
      }

      let matchedSnippet: string | undefined;
      if (textNeedle) {
        const titleHit = session.title.toLowerCase().includes(textNeedle);
        const msgHit = session.messages.find((m) => m.content.toLowerCase().includes(textNeedle));
        if (!titleHit && !msgHit) continue;
        if (msgHit) {
          matchedSnippet = msgHit.content.slice(0, 180);
        }
      }

      matched.push({
        sessionId: session.sessionId,
        title: session.title,
        model: session.model,
        status: session.status,
        updatedAtMs: session.updatedAtMs,
        totalTokens: session.totalTokens ?? 0,
        costUsd: session.costUsd ?? 0,
        messageCount: session.messages.length,
        ...(matchedSnippet ? { matchedSnippet } : {}),
      });
    }

    const sortBy = filter.sortBy ?? 'updatedAt';
    const dir = filter.sortOrder === 'asc' ? 1 : -1;

    matched.sort((a, b) => {
      if (sortBy === 'tokens') return (a.totalTokens - b.totalTokens) * dir;
      if (sortBy === 'cost') return (a.costUsd - b.costUsd) * dir;
      return (a.updatedAtMs - b.updatedAtMs) * dir;
    });

    return {
      totalMatched: matched.length,
      offset,
      limit,
      items: matched.slice(offset, offset + limit),
    };
  }
}
