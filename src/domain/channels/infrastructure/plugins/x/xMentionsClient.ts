/**
 * xMentionsClient (P9/X) — the X (Twitter) wire layer for Zavorth.
 *
 * Inbound: the mentions timeline (X API v2) — the agent listens for posts
 * that mention its account, allowlisted by the shared spine like any other
 * operator.
 *
 * Outbound: posting a reply tweet, signed with OAuth 1.0a user context
 * (HMAC-SHA1 over the parameter string) — no third-party SDK, no privilege:
 * the same fetch every channel uses.
 *
 * Transport is injectable for tests; the protocol never touches the network
 * directly.
 */

import { createHmac, randomBytes } from 'node:crypto';

export const X_API_BASE = 'https://api.x.com/2';

export interface XHttp {
  request(url: string, init: { method: string; headers: Record<string, string>; body?: string }): Promise<{ status: number; json: () => Promise<unknown> }>;
}

export interface XMention {
  /** The mention tweet's author id (the conversation partner). */
  authorId: string;
  authorUsername: string;
  /** The tweet id (used as the reply target). */
  tweetId: string;
  /** The mention text, tags stripped by the caller if desired. */
  text: string;
  createdAt: string | null;
  conversationId: string | null;
}

export interface XCredentials {
  /** App-only bearer token (read the mentions timeline). */
  bearerToken: string;
  /** OAuth 1.0a user context (post tweets). */
  apiKey?: string;
  apiSecret?: string;
  accessToken?: string;
  accessTokenSecret?: string;
}

class FetchXHttp implements XHttp {
  public async request(url: string, init: { method: string; headers: Record<string, string>; body?: string }) {
    const response = await fetch(url, init);
    return {
      status: response.status,
      json: async () => {
        const text = await response.text();
        return text ? JSON.parse(text) : {};
      },
    };
  }
}

/** Percent-encode per RFC 3986 (the OAuth vocabulary). */
function oauthEncode(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

export class XMentionsClient {
  private readonly http: XHttp;
  private readonly credentials: XCredentials;

  constructor(credentials: XCredentials, http?: XHttp) {
    this.credentials = credentials;
    this.http = http ?? new FetchXHttp();
  }

  /** Resolves the authenticated user (id + username). */
  public async getMe(): Promise<{ id: string; username: string } | null> {
    const response = await this.http.request(`${X_API_BASE}/users/me`, {
      method: 'GET',
      headers: { authorization: `Bearer ${this.credentials.bearerToken}` },
    });
    if (response.status !== 200) {
      return null;
    }
    const payload = await response.json() as { data?: { id: string; username: string } };
    return payload.data?.id ? { id: payload.data.id, username: payload.data.username } : null;
  }

  /**
   * Reads the mentions timeline since a cursor. Returns the parsed mentions
   * (newest-last) and the new cursor for the next poll.
   */
  public async listMentions(userId: string, sinceId: string | null): Promise<{ mentions: XMention[]; newestId: string | null }> {
    const params = new URLSearchParams({
      max_results: '25',
      expansions: 'author_id',
      'tweet.fields': 'conversation_id,created_at',
      'user.fields': 'username',
    });
    if (sinceId) {
      params.set('since_id', sinceId);
    }
    const response = await this.http.request(`${X_API_BASE}/users/${encodeURIComponent(userId)}/mentions?${params}`, {
      method: 'GET',
      headers: { authorization: `Bearer ${this.credentials.bearerToken}` },
    });
    if (response.status !== 200) {
      return { mentions: [], newestId: null };
    }
    const payload = await response.json() as {
      data?: Array<{ id: string; author_id: string; text: string; created_at?: string; conversation_id?: string }>;
      includes?: { users?: Array<{ id: string; username: string }> };
      meta?: { newest_id?: string };
    };
    const usersById = new Map((payload.includes?.users ?? []).map((user) => [user.id, user.username]));
    const mentions = (payload.data ?? []).map((tweet) => ({
      authorId: tweet.author_id,
      authorUsername: usersById.get(tweet.author_id) ?? tweet.author_id,
      tweetId: tweet.id,
      text: String(tweet.text ?? '').trim(),
      createdAt: tweet.created_at ?? null,
      conversationId: tweet.conversation_id ?? null,
    }));
    return { mentions, newestId: payload.meta?.newest_id ?? null };
  }

  /** True when the credentials allow posting (OAuth 1.0a user context). */
  public get canPost(): boolean {
    return Boolean(
      this.credentials.apiKey
        && this.credentials.apiSecret
        && this.credentials.accessToken
        && this.credentials.accessTokenSecret,
    );
  }

  /**
   * Posts a reply tweet. The mention tweet id is the reply target; text is
   * the agent's answer. Signed OAuth 1.0a (HMAC-SHA1).
   */
  public async postReply(inReplyToTweetId: string, text: string): Promise<{ ok: boolean; tweetId: string | null; reason: string | null }> {
    if (!this.canPost) {
      return { ok: false, tweetId: null, reason: 'X posting credentials are not configured (OAuth 1.0a user context required).' };
    }
    const body = JSON.stringify({ text, reply: { in_reply_to_tweet_id: inReplyToTweetId } });
    const url = `${X_API_BASE}/tweets`;
    const authorization = this.signOauth1a('POST', url);
    const response = await this.http.request(url, {
      method: 'POST',
      headers: {
        authorization,
        'content-type': 'application/json',
      },
      body,
    });
    if (response.status !== 201 && response.status !== 200) {
      return { ok: false, tweetId: null, reason: `X replied HTTP ${response.status}.` };
    }
    const payload = await response.json() as { data?: { id: string } };
    return { ok: true, tweetId: payload.data?.id ?? null, reason: null };
  }

  /**
   * OAuth 1.0a header for a two-legged-user-context call: HMAC-SHA1 over the
   * signature base string. The body is JSON; per RFC 5849 the body hash is
   * not part of the base string for application/json media types on X's API
   * (the signature covers the OAuth parameters and the URL).
   */
  private signOauth1a(method: string, url: string): string {
    const oauthParams: Record<string, string> = {
      oauth_consumer_key: this.credentials.apiKey ?? '',
      oauth_nonce: randomBytes(16).toString('hex'),
      oauth_signature_method: 'HMAC-SHA1',
      oauth_timestamp: String(Math.floor(Date.now() / 1000)),
      oauth_token: this.credentials.accessToken ?? '',
      oauth_version: '1.0',
    };
    const [baseUrl, query] = url.split('?');
    const queryParams = new URLSearchParams(query ?? '');
    const allParams: Array<[string, string]> = [
      ...[...queryParams.entries()],
      ...Object.entries(oauthParams),
    ].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    const parameterString = allParams
      .map(([key, value]) => `${oauthEncode(key)}=${oauthEncode(value)}`)
      .join('&');
    const baseString = [
      method.toUpperCase(),
      oauthEncode(baseUrl),
      oauthEncode(parameterString),
    ].join('&');

    const signingKey = `${oauthEncode(this.credentials.apiSecret ?? '')}&${oauthEncode(this.credentials.accessTokenSecret ?? '')}`;
    const signature = createHmac('sha1', signingKey).update(baseString).digest('base64');
    const headerParams = [
      `oauth_consumer_key="${oauthEncode(oauthParams.oauth_consumer_key)}"`,
      `oauth_nonce="${oauthEncode(oauthParams.oauth_nonce)}"`,
      `oauth_signature_method="HMAC-SHA1"`,
      `oauth_timestamp="${oauthParams.oauth_timestamp}"`,
      `oauth_token="${oauthEncode(oauthParams.oauth_token)}"`,
      `oauth_version="1.0"`,
      `oauth_signature="${oauthEncode(signature)}"`,
    ];
    return `OAuth ${headerParams.join(', ')}`;
  }
}
