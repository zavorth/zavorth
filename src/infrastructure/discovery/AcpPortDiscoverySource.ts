import type { DiscoveryCollectionResult, DiscoverySource } from '../../domain/external-agents/discovery/DiscoverySource.js';
import type { DiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { computeDiscoveredAgentFingerprint } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { acpHandshake, probeTcpPort } from './TcpPortProbe.js';

export interface AcpPortDiscoverySourceRuntime {
  readonly host?: string;
  /** Operator-configured local ports to probe — never a hardcoded catalog. */
  readonly ports?: readonly number[];
  readonly timeoutMs?: number;
  readonly probeTcp?: typeof probeTcpPort;
  readonly handshake?: typeof acpHandshake;
}

const DEFAULT_ACP_HOST = '127.0.0.1';
const DEFAULT_HANDSHAKE_TIMEOUT_MS = 1_500;

/**
 * Discovery source 5/8 (Phase P1.b.3): acp-port.
 *
 * Probes operator-configured local TCP ports for Agent Communication
 * Protocol endpoints: a quick and safe JSON-RPC `initialize` handshake
 * (same request the stdio ACP probe sends). A port that answers the
 * handshake becomes a candidate carrying the initialize result; an open
 * port without a handshake still surfaces as raw evidence for LLM
 * triage — something is listening, and classification is the LLM's job.
 */
export class AcpPortDiscoverySource implements DiscoverySource {
  public readonly sourceKind = 'acp-port' as const;

  private readonly host: string;
  private readonly ports: readonly number[];
  private readonly timeoutMs: number;
  private readonly probeTcp: typeof probeTcpPort;
  private readonly handshake: typeof acpHandshake;

  constructor(runtime: AcpPortDiscoverySourceRuntime = {}) {
    if (runtime.timeoutMs !== undefined && (!Number.isFinite(runtime.timeoutMs) || runtime.timeoutMs <= 0)) {
      throw new Error('acp port probe timeout must be a positive number of milliseconds');
    }
    this.host = runtime.host?.trim() || DEFAULT_ACP_HOST;
    this.ports = Array.isArray(runtime.ports) ? [...runtime.ports] : [];
    this.timeoutMs = runtime.timeoutMs ?? DEFAULT_HANDSHAKE_TIMEOUT_MS;
    this.probeTcp = runtime.probeTcp ?? probeTcpPort;
    this.handshake = runtime.handshake ?? acpHandshake;
  }

  public async collect(): Promise<DiscoveryCollectionResult> {
    const candidates: DiscoveredAgentCandidate[] = [];
    const warnings: string[] = [];

    if (this.ports.length === 0) {
      return { candidates, warnings: ['no ACP ports configured'] };
    }

    for (const port of this.ports) {
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        warnings.push(`skipped invalid ACP port: ${String(port)}`);
        continue;
      }
      let open = false;
      try {
        open = await this.probeTcp(this.host, port, this.timeoutMs);
      } catch (error: unknown) {
        warnings.push(`acp port probe failed for ${this.host}:${port}: ${error instanceof Error ? error.message : String(error)}`);
        continue;
      }
      if (!open) {
        continue;
      }

      let handshakeResult: Awaited<ReturnType<typeof acpHandshake>>;
      try {
        handshakeResult = await this.handshake(this.host, port, this.timeoutMs);
      } catch (error: unknown) {
        handshakeResult = {
          ok: false,
          reason: error instanceof Error ? error.message : String(error),
        };
      }

      if (handshakeResult.ok) {
        const initialize = (handshakeResult.result ?? {}) as { protocolVersion?: unknown };
        const candidate = this.candidate(port, '/initialize', {
          host: this.host,
          port,
          handshake: 'initialize',
          protocolVersion: initialize.protocolVersion ?? null,
          result: handshakeResult.result,
        }, `ACP initialize handshake answered on ${this.host}:${port}`);
        if (candidate) {
          candidates.push(candidate);
        }
        continue;
      }

      const candidate = this.candidate(port, '/tcp', {
        host: this.host,
        port,
        handshake: 'none',
        reason: handshakeResult.reason ?? null,
      }, `TCP port ${this.host}:${port} is open but no ACP initialize response arrived (${handshakeResult.reason ?? 'unknown reason'})`);
      if (candidate) {
        candidates.push(candidate);
      }
    }
    return { candidates, warnings };
  }

  private candidate(
    port: number,
    resourcePath: string,
    rawManifest: unknown,
    evidence: string,
  ): DiscoveredAgentCandidate | null {
    const fingerprint = computeDiscoveredAgentFingerprint({
      transport: 'acp',
      endpoint: `${this.host}:${port}`,
      resourcePath,
    });
    if (!fingerprint) {
      return null;
    }
    return {
      fingerprint,
      sourceKind: this.sourceKind,
      evidence: [evidence],
      rawManifest,
    };
  }
}
