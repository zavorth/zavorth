import { SurrogateTokenService, globalSurrogateTokenService } from './SurrogateTokenService.js';
import type { SentinelIpcClient } from './SentinelIpcClient.js';
import { logger } from '../../../logger.js';

export interface LocalEgressProxyOptions {
  personaId?: string;
  allowedDomains?: string[] | null;
  surrogateService?: SurrogateTokenService;
  sentinelClient?: SentinelIpcClient | null;
  fetchImpl?: typeof fetch;
}

export class LocalEgressViolationError extends Error {
  public readonly code = 'ERR_EGRESS_POLICY_VIOLATION';
  public readonly personaId: string;
  public readonly targetUrl: string;
  public readonly targetHost: string;
  public readonly allowedDomains: string[];

  constructor(personaId: string, targetUrl: string, targetHost: string, allowedDomains: string[]) {
    super(
      `Egress blocked: Persona @${personaId} is not permitted to access host "${targetHost}" (target: ${targetUrl}). Allowed domains: [${allowedDomains.join(', ')}].`,
    );
    this.name = 'LocalEgressViolationError';
    this.personaId = personaId;
    this.targetUrl = targetUrl;
    this.targetHost = targetHost;
    this.allowedDomains = allowedDomains;
  }
}

/**
 * Local Egress Gateway Proxy (F13.3 & F13.4).
 * Intercepts all agent outbound HTTP traffic to enforce:
 * 1. Strict per-persona domain whitelisting (allowedDomains)
 * 2. Edge credential swap of surrogate tokens (zavorth-surrogate:...) for real API keys/OAuth
 * 3. Security violation auditing in the Sentinel ledger
 */
export class LocalEgressProxy {
  private readonly personaId: string;
  private readonly allowedDomains: string[] | null;
  private readonly surrogateService: SurrogateTokenService;
  private readonly sentinelClient: SentinelIpcClient | null;
  private readonly fetchImpl: typeof fetch;

  constructor(options: LocalEgressProxyOptions = {}) {
    this.personaId = options.personaId || 'anonymous-agent';
    this.allowedDomains = options.allowedDomains || null;
    this.surrogateService = options.surrogateService || globalSurrogateTokenService;
    this.sentinelClient = options.sentinelClient || null;
    this.fetchImpl = options.fetchImpl || fetch;
  }

  public isHostPermitted(host: string): boolean {
    if (!this.allowedDomains || this.allowedDomains.length === 0 || this.allowedDomains.includes('*')) {
      return true;
    }

    const cleanHost = host.trim().toLowerCase();
    return this.allowedDomains.some((domain) => {
      const cleanDomain = domain.trim().toLowerCase();
      if (cleanDomain.startsWith('*.')) {
        const root = cleanDomain.slice(2);
        return cleanHost === root || cleanHost.endsWith(`.${root}`);
      }
      return cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`);
    });
  }

  /**
   * Proxied fetch execution with domain enforcement and surrogate swap.
   */
  public async fetch(url: string | URL, init: RequestInit = {}): Promise<Response> {
    const urlString = url.toString();
    let parsed: URL;
    try {
      parsed = new URL(urlString);
    } catch {
      throw new Error(`Invalid egress URL: ${urlString}`);
    }

    const targetHost = parsed.hostname;

    // 1. Enforce per-persona domain whitelist before emitting any network traffic
    if (!this.isHostPermitted(targetHost)) {
      const reason = `Blocked egress attempt to unapproved host: ${targetHost}`;
      logger.warn(`[LocalEgressProxy] ${reason}`, {
        personaId: this.personaId,
        url: urlString,
        allowedDomains: this.allowedDomains,
      });

      if (this.sentinelClient) {
        try {
          await this.sentinelClient.recordViolation(
            `egress-proxy:@${this.personaId}`,
            reason,
            { targetHost, url: urlString },
            targetHost,
          );
        } catch {
          // Ignore IPC recording error
        }
      }

      throw new LocalEgressViolationError(
        this.personaId,
        urlString,
        targetHost,
        this.allowedDomains || [],
      );
    }

    // 2. Perform edge credential swap on headers if surrogate tokens are present
    const headers = new Headers(init.headers || {});
    const authHeader = headers.get('Authorization') || headers.get('authorization');

    if (authHeader) {
      const bearerMatch = authHeader.match(/^Bearer\s+(zavorth-surrogate:[^\s]+)$/i);
      if (bearerMatch && bearerMatch[1]) {
        const surrogate = bearerMatch[1];
        const swapResult = this.surrogateService.performEdgeSwap(surrogate);
        if (!swapResult.ok || !swapResult.realToken) {
          throw new Error(`Surrogate edge swap failed: ${swapResult.error || 'unknown error'}`);
        }
        headers.set('Authorization', `Bearer ${swapResult.realToken}`);
      }
    }

    const xApiKey = headers.get('x-api-key') || headers.get('X-Api-Key');
    if (xApiKey && xApiKey.startsWith('zavorth-surrogate:')) {
      const swapResult = this.surrogateService.performEdgeSwap(xApiKey);
      if (!swapResult.ok || !swapResult.realToken) {
        throw new Error(`Surrogate edge swap failed: ${swapResult.error || 'unknown error'}`);
      }
      headers.set('x-api-key', swapResult.realToken);
    }

    const apiKey = headers.get('api-key') || headers.get('Api-Key');
    if (apiKey && apiKey.startsWith('zavorth-surrogate:')) {
      const swapResult = this.surrogateService.performEdgeSwap(apiKey);
      if (!swapResult.ok || !swapResult.realToken) {
        throw new Error(`Surrogate edge swap failed: ${swapResult.error || 'unknown error'}`);
      }
      headers.set('api-key', swapResult.realToken);
    }

    // 3. Dispatch outbound request with swapped credentials
    const response = await this.fetchImpl(url, {
      ...init,
      headers,
    });

    if (this.sentinelClient) {
      try {
        await this.sentinelClient.send('recordViolation', {
          source: `egress-proxy:@${this.personaId}`,
          reason: 'egress.dispatched',
          details: { targetHost, url: urlString, status: response.status },
          target: targetHost,
        });
      } catch {
        // Non-blocking telemetry
      }
    }

    return response;
  }
}
