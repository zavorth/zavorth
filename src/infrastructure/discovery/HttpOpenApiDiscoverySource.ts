import type { DiscoveryCollectionResult, DiscoverySource } from '../../domain/external-agents/discovery/DiscoverySource.js';
import type { DiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { computeDiscoveredAgentFingerprint } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { readBodyCapped, withProbeTimeout } from '../../shared/infrastructure/external-agents/TransportRuntime.js';

const PROBE_TIMEOUT_MS = 5_000;
const MAX_BODY_BYTES = 64 * 1024;
const PROBE_PATHS = ['/.well-known/agent.json', '/openapi.json'] as const;

export interface HttpOpenApiDiscoverySourceRuntime {
  /** Operator-configured base URLs to probe — never a hardcoded catalog. */
  readonly targets?: readonly string[];
  readonly fetch?: typeof globalThis.fetch;
  readonly timeoutMs?: number;
}

interface ManifestFetch {
  readonly ok: boolean;
  readonly status?: number;
  readonly json?: unknown;
  readonly reason?: string;
}

/**
 * Discovery source 4/8 (Phase P1.b.2): http-openapi.
 *
 * Lightweight, fail-soft probe of operator-declared base URLs: asks for
 * /.well-known/agent.json first and /openapi.json as fallback. Every
 * request reuses the house transport probe helpers (bounded timeout and
 * capped body) so one dead endpoint can never hang or bloat a discovery
 * round; targets that answer nothing degrade into warnings only.
 */
export class HttpOpenApiDiscoverySource implements DiscoverySource {
  public readonly sourceKind = 'http-openapi' as const;

  private readonly targets: readonly string[];
  private readonly fetchImpl: typeof globalThis.fetch | undefined;
  private readonly timeoutMs: number;

  constructor(runtime: HttpOpenApiDiscoverySourceRuntime = {}) {
    if (runtime.timeoutMs !== undefined && (!Number.isFinite(runtime.timeoutMs) || runtime.timeoutMs <= 0)) {
      throw new Error('http openapi probe timeout must be a positive number of milliseconds');
    }
    this.targets = Array.isArray(runtime.targets) ? [...runtime.targets] : [];
    this.fetchImpl = runtime.fetch ?? globalThis.fetch?.bind(globalThis);
    this.timeoutMs = runtime.timeoutMs ?? PROBE_TIMEOUT_MS;
  }

  public async collect(): Promise<DiscoveryCollectionResult> {
    const candidates: DiscoveredAgentCandidate[] = [];
    const warnings: string[] = [];

    if (!this.fetchImpl) {
      return { candidates, warnings: ['http probe unavailable: fetch is not defined in this runtime'] };
    }
    if (this.targets.length === 0) {
      return { candidates, warnings: ['no http probe targets configured'] };
    }

    for (const rawTarget of this.targets) {
      const candidate = await this.probeTarget(rawTarget, warnings);
      if (candidate) {
        candidates.push(candidate);
      }
    }
    return { candidates, warnings };
  }

  private async probeTarget(rawTarget: string, warnings: string[]): Promise<DiscoveredAgentCandidate | null> {
    let base: URL;
    try {
      base = new URL(String(rawTarget).trim());
    } catch {
      warnings.push(`target ${rawTarget} is not a valid URL; skipped`);
      return null;
    }
    if (base.protocol !== 'http:' && base.protocol !== 'https:') {
      warnings.push(`target ${rawTarget} must be http(s); skipped`);
      return null;
    }

    const endpoint = base.toString().replace(/\/+$/, '');
    let lastReason = 'no manifest path answered';
    for (const probePath of PROBE_PATHS) {
      const targetUrl = new URL(probePath, base);
      const fetched = await this.fetchManifest(targetUrl);
      if (!fetched.ok) {
        lastReason = fetched.reason ?? lastReason;
        continue;
      }
      const fingerprint = computeDiscoveredAgentFingerprint({
        transport: 'http',
        endpoint,
        resourcePath: probePath,
      });
      if (!fingerprint) {
        lastReason = 'candidate had no usable transport anchor';
        continue;
      }
      return {
        fingerprint,
        sourceKind: this.sourceKind,
        evidence: [`probed ${targetUrl.toString()} and received a manifest (HTTP ${fetched.status})`],
        rawManifest: fetched.json,
      };
    }
    warnings.push(`target ${endpoint} yielded no agent or openapi manifest (${lastReason})`);
    return null;
  }

  private async fetchManifest(targetUrl: URL): Promise<ManifestFetch> {
    const fetchNow = this.fetchImpl;
    if (!fetchNow) {
      return { ok: false, reason: 'fetch is not available in this runtime' };
    }
    try {
      const response = await withProbeTimeout(
        (signal) =>
          fetchNow(targetUrl.toString(), {
            method: 'GET',
            signal,
            redirect: 'follow',
          }),
        this.timeoutMs,
        `HTTP openapi probe ${targetUrl.toString()}`,
      );
      if (response.status >= 400) {
        return { ok: false, reason: `HTTP ${response.status}` };
      }
      const body = await readBodyCapped(response, MAX_BODY_BYTES);
      try {
        const json: unknown = JSON.parse(body);
        if (!json || typeof json !== 'object') {
          return { ok: false, status: response.status, reason: 'manifest is not a JSON object' };
        }
        return { ok: true, status: response.status, json };
      } catch {
        return { ok: false, status: response.status, reason: 'manifest body is not valid JSON' };
      }
    } catch (error: unknown) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }
}
