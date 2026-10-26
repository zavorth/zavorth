import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { McpVigilanceManifestLoader } from '../../../domain/channels/companion/infrastructure/McpVigilanceManifest.js';
import type {
  CompanionDiscoveryCandidate,
  ICompanionDiscoverySource,
} from '../../../domain/channels/companion/contracts/CompanionProfileContracts.js';

export interface McpConnectorDiscoveryAdapterOptions {
  readonly manifestPath?: string;
}

/**
 * Connector discovery (U0.5): enumerates the servers already curated in the
 * vigilance source manifest through the existing loader - no MCP runtime is
 * started and no tool is called. The manifest carries server ids only, so
 * the candidate label is the server id. A missing or unreadable manifest
 * logs loudly and yields no candidates: discovery never crashes onboarding.
 */
export class McpConnectorDiscoveryAdapter implements ICompanionDiscoverySource {
  public readonly sourceKind = 'connector' as const;

  private readonly loader: McpVigilanceManifestLoader;

  public constructor(options: McpConnectorDiscoveryAdapterOptions = {}) {
    this.loader = new McpVigilanceManifestLoader(options.manifestPath);
  }

  public async discover(): Promise<CompanionDiscoveryCandidate[]> {
    try {
      const entries = this.loader.loadEnabled();
      const seen = new Set<string>();
      const candidates: CompanionDiscoveryCandidate[] = [];
      for (const entry of entries) {
        if (seen.has(entry.mcpServer)) {
          continue;
        }
        seen.add(entry.mcpServer);
        candidates.push({ kind: 'connector', id: entry.mcpServer, label: entry.mcpServer });
      }
      return candidates;
    } catch (error: unknown) {
      logger.error(
        '[McpConnectorDiscovery] Failed to read the vigilance source manifest; connector discovery returned no candidates.',
        { error: error instanceof Error ? error.message : String(error) },
      );
      return [];
    }
  }
}
