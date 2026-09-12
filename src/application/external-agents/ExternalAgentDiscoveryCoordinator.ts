import crypto from 'crypto';
import type {
  ExternalAgentHarnessAdapter,
  HarnessProbeResult,
} from '../../infrastructure/external-agents/harness/ExternalAgentHarnessAdapter.js';
import { ExternalAgentHarnessAdapterRegistry } from '../../infrastructure/external-agents/harness/ExternalAgentHarnessAdapterRegistry.js';
import { AcpProtocolAdapter } from '../../infrastructure/external-agents/harness/AcpProtocolAdapter.js';
import { McpToolBridgeAdapter } from '../../infrastructure/external-agents/harness/McpToolBridgeAdapter.js';
import { StructuredCliProcessAdapter } from '../../infrastructure/external-agents/harness/StructuredCliProcessAdapter.js';

export type ExternalAgentCandidate = {
  candidateId: string;
  command: string;
  fingerprintSha256: string;
  supportedProtocols: string[];
  preferredProtocol: string;
  confidenceScore: number; // 0 - 100
  isPromoted: boolean; // true if confidenceScore >= 80
  discoveredAtIso: string;
  probeEvidence: Record<string, HarnessProbeResult>;
};

/**
 * Enterprise Application Coordinator: Multi-Signal External Agent Discovery.
 * Evaluates external binaries and services across an intelligent probe ladder
 * (ACP -> MCP -> CLI), calculating a Bayesian-style weighted confidence score.
 */
export class ExternalAgentDiscoveryCoordinator {
  private readonly registry: ExternalAgentHarnessAdapterRegistry;
  private readonly fingerprintCache = new Map<string, ExternalAgentCandidate>();

  public constructor(registry?: ExternalAgentHarnessAdapterRegistry) {
    if (registry) {
      this.registry = registry;
    } else {
      this.registry = new ExternalAgentHarnessAdapterRegistry();
      this.registry.register(new AcpProtocolAdapter());
      this.registry.register(new McpToolBridgeAdapter());
      this.registry.register(new StructuredCliProcessAdapter());
    }
  }

  /**
   * Computes a deterministic SHA-256 fingerprint for a candidate target.
   */
  public computeFingerprint(target: { command: string; cwd?: string }): string {
    const raw = `${target.command.trim()}::${target.cwd ? target.cwd.trim() : ''}`;
    return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
  }

  /**
   * Discovers and evaluates an external agent target using the multi-signal probe ladder.
   */
  public async discoverAgent(target: { command: string; cwd?: string }): Promise<ExternalAgentCandidate> {
    const fingerprint = this.computeFingerprint(target);
    const cached = this.fingerprintCache.get(fingerprint);
    if (cached) {
      return cached;
    }

    const probeEvidence: Record<string, HarnessProbeResult> = {};
    const supportedProtocols: string[] = [];
    let weightedPoints = 0;
    const maxPoints = 100;

    // Step 1: Probe ACP
    const acpAdapter = this.registry.get('acp');
    if (acpAdapter) {
      const acpProbe = await acpAdapter.probe({ command: target.command, cwd: target.cwd });
      probeEvidence.acp = acpProbe;
      if (acpProbe.reachable) {
        supportedProtocols.push('acp');
        weightedPoints += 45; // ACP provides highest fidelity
      }
    }

    // Step 2: Probe MCP
    const mcpAdapter = this.registry.get('mcp');
    if (mcpAdapter) {
      const mcpProbe = await mcpAdapter.probe({ command: target.command, cwd: target.cwd });
      probeEvidence.mcp = mcpProbe;
      if (mcpProbe.reachable) {
        supportedProtocols.push('mcp');
        weightedPoints += 35; // MCP provides rich tool bridging
      }
    }

    // Step 3: Probe CLI
    const cliAdapter = this.registry.get('cli');
    if (cliAdapter) {
      const cliProbe = await cliAdapter.probe({ command: target.command, cwd: target.cwd });
      probeEvidence.cli = cliProbe;
      if (cliProbe.reachable) {
        supportedProtocols.push('cli');
        weightedPoints += 20; // CLI process baseline
      }
    }

    const confidenceScore = Math.min(100, Math.round((weightedPoints / maxPoints) * 100));
    const preferredProtocol = supportedProtocols.includes('acp')
      ? 'acp'
      : supportedProtocols.includes('mcp')
        ? 'mcp'
        : supportedProtocols.includes('cli')
          ? 'cli'
          : 'unknown';

    const candidate: ExternalAgentCandidate = {
      candidateId: `ext-agent-${fingerprint.slice(0, 12)}`,
      command: target.command,
      fingerprintSha256: fingerprint,
      supportedProtocols,
      preferredProtocol,
      confidenceScore,
      isPromoted: confidenceScore >= 80,
      discoveredAtIso: new Date().toISOString(),
      probeEvidence,
    };

    this.fingerprintCache.set(fingerprint, candidate);
    return candidate;
  }
}
