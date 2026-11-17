/**
 * XResearchClient — the X (Twitter) read-only research transport for the
 * agent's tools. Bearer-only, app-level, public data: recent search, post
 * lookup by id, and a user's recent posts.
 *
 * This is the tools' own thin seam: it never touches the x CHANNEL's
 * internals (the channel is the conversation surface; this is the research
 * hand) and it never writes — a research client that could post would be a
 * privilege the research role does not need.
 */

import type { XResearchTransport } from './XResearchTransport.js';

export const X_RESEARCH_API_BASE = 'https://api.x.com/2';

export interface XResearchPost {
  id: string;
  authorUsername: string;
  authorName: string;
  text: string;
  createdAt: string | null;
  likes: number;
  reposts: number;
  replies: number;
}

export interface XResearchCredentials {
  bearerToken: string;
}

/** Reads the research credential from the environment (the channel's seam). */
export function readXResearchCredentials(env: NodeJS.ProcessEnv = process.env): XResearchCredentials | null {
  const bearerToken = String(env.X_BEARER_TOKEN ?? '').trim();
  return bearerToken ? { bearerToken } : null;
}

export class XResearchClient {
  private readonly transport: XResearchTransport;
  private readonly credentials: XResearchCredentials | null;

  constructor(options: { credentials?: XResearchCredentials | null; transport?: XResearchTransport; env?: NodeJS.ProcessEnv } = {}) {
    this.credentials = options.credentials !== undefined
      ? options.credentials
      : readXResearchCredentials(options.env);
    this.transport = options.transport ?? defaultXResearchTransport();
  }

  public get configured(): boolean {
    return this.credentials !== null;
  }

  /** Honest unavailability message for LLM-facing results. */
  public unconfiguredGuidance(): string {
    return 'X research is unavailable: X_BEARER_TOKEN is not set. Ask the operator to configure X_BEARER_TOKEN to enable X (Twitter) research.';
  }

  /** Recent public posts matching a query (X API v2 recent search). */
  public async searchRecentPosts(query: string, maxResults: number): Promise<XResearchPost[]> {
    if (!this.credentials) {
      return [];
    }
    const params = new URLSearchParams({
      query,
      max_results: String(Math.min(Math.max(maxResults, 10), 100)),
      expansions: 'author_id',
      'tweet.fields': 'created_at,public_metrics',
      'user.fields': 'username,name',
    });
    const payload = await this.getJson(`${X_RESEARCH_API_BASE}/tweets/search/recent?${params}`);
    return parsePostEnvelope(payload);
  }

  /** Reads specific posts by id (up to 10 per call per the v2 contract). */
  public async readPostsByIds(ids: string[]): Promise<XResearchPost[]> {
    if (!this.credentials || ids.length === 0) {
      return [];
    }
    const params = new URLSearchParams({
      ids: ids.slice(0, 10).join(','),
      expansions: 'author_id',
      'tweet.fields': 'created_at,public_metrics',
      'user.fields': 'username,name',
    });
    const payload = await this.getJson(`${X_RESEARCH_API_BASE}/tweets?${params}`);
    return parsePostEnvelope(payload);
  }

  /** A user's recent posts, resolved by username. */
  public async readUserPosts(username: string, maxResults: number): Promise<XResearchPost[]> {
    if (!this.credentials) {
      return [];
    }
    const userParams = new URLSearchParams({ 'user.fields': 'username,name' });
    const userPayload = await this.getJson(
      `${X_RESEARCH_API_BASE}/users/by/username/${encodeURIComponent(username)}?${userParams}`,
    );
    const user = (userPayload as { data?: { id?: string } }).data;
    const userId = user?.id;
    if (!userId) {
      return [];
    }
    const params = new URLSearchParams({
      max_results: String(Math.min(Math.max(maxResults, 5), 100)),
      'tweet.fields': 'created_at,public_metrics',
    });
    const postsPayload = await this.getJson(
      `${X_RESEARCH_API_BASE}/users/${encodeURIComponent(userId)}/tweets?${params}`,
    );
    const users = [{ id: userId, username, name: username }];
    return parsePostEnvelope(postsPayload, users);
  }

  private async getJson(url: string): Promise<unknown> {
    const { status, body } = await this.transport.request(url, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${this.credentials?.bearerToken ?? ''}`,
        'user-agent': 'zavorth-research/1.0',
      },
    });
    if (status === 429) {
      throw new Error('X research rate limit reached; retry later with a smaller request.');
    }
    if (status === 401 || status === 403) {
      throw new Error('X research credentials were rejected (check X_BEARER_TOKEN scopes).');
    }
    if (status >= 500) {
      throw new Error(`X research upstream is unavailable (HTTP ${status}).`);
    }
    if (status !== 200) {
      throw new Error(`X research request failed (HTTP ${status}).`);
    }
    return body();
  }
}

/** Parses the shared post-envelope shape (data + author expansion). */
function parsePostEnvelope(
  payload: unknown,
  fallbackUsers?: Array<{ id: string; username: string; name: string }>,
): XResearchPost[] {
  const envelope = payload as {
    data?: Array<{
      id: string;
      text: string;
      author_id?: string;
      created_at?: string;
      public_metrics?: { like_count?: number; retweet_count?: number; reply_count?: number };
    }>;
    includes?: { users?: Array<{ id: string; username: string; name?: string }> };
  };
  const users = new Map(
    (envelope.includes?.users ?? fallbackUsers ?? []).map((user) => [user.id, user]),
  );
  return (envelope.data ?? []).map((tweet) => ({
    id: tweet.id,
    authorUsername: users.get(tweet.author_id ?? '')?.username ?? 'unknown',
    authorName: users.get(tweet.author_id ?? '')?.name ?? 'unknown',
    text: String(tweet.text ?? '').trim(),
    createdAt: tweet.created_at ?? null,
    likes: tweet.public_metrics?.like_count ?? 0,
    reposts: tweet.public_metrics?.retweet_count ?? 0,
    replies: tweet.public_metrics?.reply_count ?? 0,
  }));
}

/** The default transport over the global fetch. */
export function defaultXResearchTransport(): XResearchTransport {
  return {
    request: async (url, init) => {
      const response = await globalThis.fetch(url, init);
      return {
        status: response.status,
        body: async () => {
          const text = await response.text();
          return text ? JSON.parse(text) : {};
        },
      };
    },
  };
}
