import type { DiscoveryCollectionResult, DiscoverySource } from '../../domain/external-agents/discovery/DiscoverySource.js';
import type { DiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { computeDiscoveredAgentFingerprint } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { probeTcpPort } from './TcpPortProbe.js';

export interface NetworkServiceDiscoverySourceRuntime {
  /** Opt-in switch — the subnet scan never runs by default. */
  readonly enabled?: boolean;
  /** Operator-declared "host:port" targets; nothing is scanned implicitly. */
  readonly targets?: readonly string[];
  readonly timeoutMs?: number;
  readonly probeTcp?: typeof probeTcpPort;
}

const DEFAULT_TCP_TIMEOUT_MS = 1_000;

/**
 * Discovery source 7/8 (Phase P1.b.3): network-service.
 *
 * Opt-in local network service discovery (default OFF). The operator
 * declares which host:port targets may be probed; a target that answers
 * the bounded TCP probe becomes a raw candidate for LLM triage. Strictly
 * fail-soft — every failure degrades into warnings, the overall discovery
 * run never aborts, and no target outside the explicit list is touched.
 */
export class NetworkServiceDiscoverySource implements DiscoverySource {
  public readonly sourceKind = 'network-service' as const;

  private readonly enabled: boolean;
  private readonly targets: readonly string[];
  private readonly timeoutMs: number;
  private readonly probeTcp: typeof probeTcpPort;

  constructor(runtime: NetworkServiceDiscoverySourceRuntime = {}) {
    if (runtime.timeoutMs !== undefined && (!Number.isFinite(runtime.timeoutMs) || runtime.timeoutMs <= 0)) {
      throw new Error('network service probe timeout must be a positive number of milliseconds');
    }
    this.enabled = runtime.enabled === true;
    this.targets = Array.isArray(runtime.targets) ? [...runtime.targets] : [];
    this.timeoutMs = runtime.timeoutMs ?? DEFAULT_TCP_TIMEOUT_MS;
    this.probeTcp = runtime.probeTcp ?? probeTcpPort;
  }

  public async collect(): Promise<DiscoveryCollectionResult> {
    if (!this.enabled) {
      return { candidates: [], warnings: ['network service scan is opt-in and disabled by default'] };
    }
    if (this.targets.length === 0) {
      return { candidates: [], warnings: ['network service scan enabled but no targets configured'] };
    }

    const candidates: DiscoveredAgentCandidate[] = [];
    const warnings: string[] = [];

    for (const rawTarget of this.targets) {
      const target = String(rawTarget || '').trim();
      const separator = target.lastIndexOf(':');
      const host = separator > 0 ? target.slice(0, separator) : '';
      const port = Number(target.slice(separator + 1));
      if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
        warnings.push(`skipped invalid network target: ${target}`);
        continue;
      }

      let open = false;
      try {
        open = await this.probeTcp(host, port, this.timeoutMs);
      } catch (error: unknown) {
        warnings.push(`network probe failed for ${host}:${port}: ${error instanceof Error ? error.message : String(error)}`);
        continue;
      }
      if (!open) {
        continue;
      }

      const fingerprint = computeDiscoveredAgentFingerprint({
        transport: 'network',
        endpoint: `${host}:${port}`,
      });
      if (!fingerprint) {
        warnings.push(`skipped unanchorable network target: ${host}:${port}`);
        continue;
      }
      candidates.push({
        fingerprint,
        sourceKind: this.sourceKind,
        evidence: [`TCP probe answered on ${host}:${port} — a network service is listening`],
        rawManifest: { host, port, tcpOpen: true },
      });
    }
    return { candidates, warnings };
  }
}
