import fs from 'node:fs';
import path from 'node:path';
import type { DiscoveryCollectionResult, DiscoverySource } from '../../domain/external-agents/discovery/DiscoverySource.js';
import type { DiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { parseDiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';

export interface FederatedRegistryDiscoverySourceRuntime {
  readonly projectRoot?: string;
  /** Defaults to <projectRoot>/data/runtime/federated-agent-registry.json. */
  readonly registryFile?: string;
  readonly existsSync?: typeof fs.existsSync;
  readonly readFileSync?: typeof fs.readFileSync;
}

/**
 * Discovery source 8/8 (Phase P1.b.3): federated-registry.
 *
 * Adapter over the ecosystem's federated agent registry — a shared data
 * contract (JSON file) that federated Zavorth nodes maintain. Entries must
 * conform to the canonical DiscoveredAgentCandidate strict schema and are
 * validated fail-closed at this boundary, preserving each entry's original
 * sourceKind provenance. No federated content yet is a clean offline
 * state: warnings only, the run never aborts.
 */
export class FederatedRegistryDiscoverySource implements DiscoverySource {
  public readonly sourceKind = 'federated-registry' as const;

  private readonly registryFile: string;
  private readonly existsSync: typeof fs.existsSync;
  private readonly readFileSync: typeof fs.readFileSync;

  constructor(runtime: FederatedRegistryDiscoverySourceRuntime = {}) {
    const projectRoot = runtime.projectRoot ?? process.cwd();
    this.registryFile =
      runtime.registryFile ?? path.join(projectRoot, 'data', 'runtime', 'federated-agent-registry.json');
    this.existsSync = runtime.existsSync ?? fs.existsSync.bind(fs);
    this.readFileSync = runtime.readFileSync ?? fs.readFileSync.bind(fs);
  }

  public async collect(): Promise<DiscoveryCollectionResult> {
    if (!this.existsSync(this.registryFile)) {
      return {
        candidates: [],
        warnings: [`federated registry file not found (ecosystem not federated yet): ${this.registryFile}`],
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(this.readFileSync(this.registryFile, 'utf8') as string);
    } catch (error: unknown) {
      return {
        candidates: [],
        warnings: [
          `federated registry file is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
        ],
      };
    }

    const entries = (parsed as { candidates?: unknown } | null)?.candidates;
    if (!Array.isArray(entries)) {
      return { candidates: [], warnings: ['federated registry has no candidates array'] };
    }

    const candidates: DiscoveredAgentCandidate[] = [];
    const warnings: string[] = [];
    let dropped = 0;
    for (const raw of entries) {
      const candidate = parseDiscoveredAgentCandidate(raw);
      if (candidate) {
        candidates.push(candidate);
      } else {
        dropped += 1;
      }
    }
    if (dropped > 0) {
      warnings.push(`federated registry dropped ${dropped} invalid candidate(s) fail-closed`);
    }
    return { candidates, warnings };
  }
}
