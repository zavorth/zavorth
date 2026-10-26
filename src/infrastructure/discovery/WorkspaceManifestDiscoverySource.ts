import type { DiscoveryCollectionResult, DiscoverySource } from '../../domain/external-agents/discovery/DiscoverySource.js';
import type { DiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { MCP_WORKER_LABEL, mapSkillWorkerHitToCandidate } from './SkillWorkerHitMapper.js';
import type { SkillWorkerDiscoveryService } from '../../domain/ecosystem/application/SkillWorkerDiscoveryService.js';
import { SkillWorkerDiscoveryService as DefaultSkillWorkerDiscoveryService } from '../../domain/ecosystem/application/SkillWorkerDiscoveryService.js';

type SkillWorkerDiscoveryPort = Pick<SkillWorkerDiscoveryService, 'scanWorkerCandidates'>;

export interface WorkspaceManifestDiscoverySourceRuntime {
  readonly projectRoot?: string;
  /** Structural port for tests; defaults to the real workspace scan. */
  readonly discovery?: SkillWorkerDiscoveryPort;
  readonly limit?: number;
}

/**
 * Discovery source 1/8 (Phase P1.b.2): workspace-manifest.
 *
 * Thin wrapper over the existing SkillWorkerDiscoveryService workspace
 * scan (package.json bins, agent identity markers such as AGENTS.md).
 * MCP config hits are left to the mcp-config source — this layer only
 * projects the existing scan onto the canonical candidate contract,
 * never re-walking the workspace itself.
 */
export class WorkspaceManifestDiscoverySource implements DiscoverySource {
  public readonly sourceKind = 'workspace-manifest' as const;

  private readonly discovery: SkillWorkerDiscoveryPort;
  private readonly limit: number;

  constructor(runtime: WorkspaceManifestDiscoverySourceRuntime = {}) {
    this.discovery =
      runtime.discovery ?? new DefaultSkillWorkerDiscoveryService({ projectRoot: runtime.projectRoot });
    this.limit = Math.max(1, Math.min(200, runtime.limit ?? 50));
  }

  public async collect(): Promise<DiscoveryCollectionResult> {
    const candidates: DiscoveredAgentCandidate[] = [];
    const warnings: string[] = [];
    try {
      const hits = this.discovery.scanWorkerCandidates('', this.limit);
      let skipped = 0;
      for (const hit of hits) {
        if (hit.label === MCP_WORKER_LABEL) {
          continue;
        }
        const candidate = mapSkillWorkerHitToCandidate(hit, this.sourceKind);
        if (!candidate) {
          skipped += 1;
          continue;
        }
        candidates.push(candidate);
      }
      if (skipped > 0) {
        warnings.push(`workspace scan skipped ${skipped} unanchored candidate(s) fail-closed`);
      }
    } catch (error: unknown) {
      return {
        candidates: [],
        warnings: [`workspace manifest scan failed: ${error instanceof Error ? error.message : String(error)}`],
      };
    }
    return { candidates, warnings };
  }
}
