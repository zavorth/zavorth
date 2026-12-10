export interface JmapConfig {
  readonly sessionUrl: string;
  readonly bearerToken: string;
}

export interface JmapSessionSummary {
  readonly apiUrl: string;
  readonly primaryMailAccountId: string | null;
}

export type JmapFetchPort = typeof fetch;

/**
 * Provider-agnostic RFC 8620 / 8621 JMAP mail adapter (Stalwart, Cyrus,
 * Fastmail, etc.) using standard JSON HTTP calls without vendor lock-in.
 */
export class JmapMailAdapter {
  readonly #config: JmapConfig;
  readonly #fetchFn: JmapFetchPort;

  constructor(config: JmapConfig, fetchFn: JmapFetchPort = fetch) {
    this.#config = config;
    this.#fetchFn = fetchFn;
  }

  public async getSession(): Promise<JmapSessionSummary> {
    const res = await this.#fetchFn(this.#config.sessionUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${this.#config.bearerToken}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`JMAP session failed with status ${res.status}`);
    }
    const json = (await res.json()) as {
      apiUrl?: string;
      primaryAccounts?: Record<string, string>;
    };
    return {
      apiUrl: String(json.apiUrl ?? ''),
      primaryMailAccountId: json.primaryAccounts?.['urn:ietf:params:jmap:mail'] ?? null,
    };
  }

  public async queryRecentMessages(limit = 20): Promise<unknown> {
    const session = await this.getSession();
    const accountId = session.primaryMailAccountId;
    if (!session.apiUrl || !accountId) {
      throw new Error('JMAP session missing apiUrl or primary mail account.');
    }
    const res = await this.#fetchFn(session.apiUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.#config.bearerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        using: ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:mail'],
        methodCalls: [
          ['Email/query', { accountId, sort: [{ property: 'receivedAt', isAscending: false }], limit }, 'q1'],
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`JMAP Email/query failed with status ${res.status}`);
    }
    return res.json();
  }
}
