import { randomUUID } from 'node:crypto';
import { EgressNetPolicyGuard } from '../../security/EgressNetPolicyGuard.js';

export interface CapturedProxyExchange {
  readonly id: string;
  readonly timestampMs: number;
  readonly method: string;
  readonly host: string;
  readonly redactedUrl: string;
  readonly statusCode: number;
  readonly durationMs: number;
  readonly requestHeaders: Readonly<Record<string, string>>;
  readonly responseHeaders: Readonly<Record<string, string>>;
  readonly tlsVerified: boolean;
  readonly sourceAgentId?: string;
}

export interface ProxyCaptureQuery {
  readonly host?: string;
  readonly method?: string;
  readonly minStatus?: number;
  readonly limit?: number;
}

const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'x-zavorth-token',
]);

/**
 * Local diagnostic HTTP/TLS exchange inspector with automatic URL and header
 * secret redaction backed by `EgressNetPolicyGuard.redactSensitiveUrl`.
 */
export class LocalProxyCaptureService {
  private readonly maxEntries: number;
  private readonly entries: CapturedProxyExchange[] = [];
  private readonly nowMs: () => number;

  constructor(options?: { readonly maxEntries?: number; readonly nowMs?: () => number }) {
    this.maxEntries = Math.max(10, options?.maxEntries ?? 250);
    this.nowMs = options?.nowMs ?? (() => Date.now());
  }

  public recordExchange(input: {
    readonly method: string;
    readonly url: string;
    readonly statusCode: number;
    readonly durationMs: number;
    readonly requestHeaders?: Readonly<Record<string, string>>;
    readonly responseHeaders?: Readonly<Record<string, string>>;
    readonly tlsVerified?: boolean;
    readonly sourceAgentId?: string;
  }): CapturedProxyExchange {
    const redactedUrl = EgressNetPolicyGuard.redactSensitiveUrl(input.url);
    let host = 'unknown';
    try {
      host = new URL(input.url).hostname.toLowerCase();
    } catch {
      host = 'invalid-host';
    }

    const entry: CapturedProxyExchange = {
      id: `cap_${randomUUID()}`,
      timestampMs: this.nowMs(),
      method: input.method.trim().toUpperCase(),
      host,
      redactedUrl,
      statusCode: input.statusCode,
      durationMs: Math.max(0, input.durationMs),
      requestHeaders: this.redactHeaders(input.requestHeaders),
      responseHeaders: this.redactHeaders(input.responseHeaders),
      tlsVerified: input.tlsVerified ?? true,
      ...(input.sourceAgentId ? { sourceAgentId: input.sourceAgentId } : {}),
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }
    return entry;
  }

  public query(filter: ProxyCaptureQuery = {}): readonly CapturedProxyExchange[] {
    const hostNeedle = filter.host?.trim().toLowerCase() ?? '';
    const methodNeedle = filter.method?.trim().toUpperCase() ?? '';
    const limit = Math.min(200, Math.max(1, filter.limit ?? 50));

    const filtered = this.entries.filter((item) => {
      if (hostNeedle && !item.host.includes(hostNeedle)) return false;
      if (methodNeedle && item.method !== methodNeedle) return false;
      if (typeof filter.minStatus === 'number' && item.statusCode < filter.minStatus) return false;
      return true;
    });

    return filtered.slice(-limit).reverse();
  }

  public clear(): void {
    this.entries.length = 0;
  }

  private redactHeaders(headers?: Readonly<Record<string, string>>): Readonly<Record<string, string>> {
    if (!headers) return {};
    const safe: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers)) {
      const lowered = key.trim().toLowerCase();
      if (SENSITIVE_HEADER_KEYS.has(lowered) || lowered.includes('secret') || lowered.includes('token')) {
        safe[key] = '[REDACTED]';
      } else {
        safe[key] = value;
      }
    }
    return safe;
  }
}
