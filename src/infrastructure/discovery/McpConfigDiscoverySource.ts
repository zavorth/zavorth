import type { DiscoveryCollectionResult, DiscoverySource } from '../../domain/external-agents/discovery/DiscoverySource.js';
import type { DiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import { MCP_WORKER_LABEL, mapSkillWorkerHitToCandidate } from './SkillWorkerHitMapper.js';
import type { SkillWorkerDiscoveryService } from '../../domain/ecosystem/application/SkillWorkerDiscoveryService.js';
import { SkillWorkerDiscoveryService as DefaultSkillWorkerDiscoveryService } from '../../domain/ecosystem/application/SkillWorkerDiscoveryService.js';

type SkillWorkerDiscoveryPort = Pick<SkillWorkerDiscoveryService, 'scanWorkerCandidates'>;

export interface McpConfigDiscoverySourceRuntime {
  readonly projectRoot?: string;
  /** Structural port for tests; defaults to the real workspace scan. */
  readonly discovery?: SkillWorkerDiscoveryPort;
  readonly limit?: number;
}

/**
 * Discovery source 2/8 (Phase P1.b.2): mcp-config.
 *
 * Thin wrapper over the MCP config discovery that already exists inside
 * SkillWorkerDiscoveryService (.mcp.json / mcp.json / .zavorth/mcp.json at
 * the project root). No config file is re-read here — the source only
 * projects the existing scan's MCP hits onto the candidate contract.
 */
export class McpConfigDiscoverySource implements DiscoverySource {
  public readonly sourceKind = 'mcp-config' as const;

  private readonly discovery: SkillWorkerDiscoveryPort;
  private readonly limit: number;

  constructor(runtime: McpConfigDiscoverySourceRuntime = {}) {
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
        if (hit.label !== MCP_WORKER_LABEL) {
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
        warnings.push(`mcp config scan skipped ${skipped} unanchored candidate(s) fail-closed`);
      }
    } catch (error: unknown) {
      return {
        candidates: [],
        warnings: [`mcp config scan failed: ${error instanceof Error ? error.message : String(error)}`],
      };
    }
    return { candidates, warnings };
  }
}
