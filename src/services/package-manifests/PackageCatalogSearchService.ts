import {
  GatewayChannelRegistryService,
  type GatewayChannelRegistryEntry,
} from '../GatewayChannelRegistryService.js';
import {
  PluginCuratedMarketplaceService,
  type CuratedMarketplaceEntry,
} from '../../domain/ecosystem/infrastructure/plugins/PluginCuratedMarketplaceService.js';
import { SkillRemoteCatalogService, type SkillCatalogEntry } from '../../domain/ecosystem/infrastructure/skills/SkillRemoteCatalogService.js';
import {
  ProviderCatalogRegistry,
  type RegisteredProvider,
} from '../providers/catalog/ProviderCatalogRegistry.js';

export type PackageSearchKind = 'capability' | 'skill' | 'provider' | 'channel';

export type PackageSearchRow = {
  kind: PackageSearchKind;
  id: string;
  name: string;
  description?: string;
  tags?: string[];
  source: string;
};

export type PackageCatalogSearchResult = {
  ok: boolean;
  query: string;
  rows: PackageSearchRow[];
  counts: Record<PackageSearchKind, number>;
  findings: string[];
};

type CatalogSearchSources = {
  curatedMarketplace: { list(options?: { root?: string }): { entries: CuratedMarketplaceEntry[] } };
  skillCatalog: { list(options?: { root?: string }): { entries: SkillCatalogEntry[] } };
  providerRegistry: { getAll(): RegisteredProvider[] };
  channelRegistry: { listChannels(): GatewayChannelRegistryEntry[] };
};

export type PackageCatalogSearchRuntime = Partial<CatalogSearchSources> & {
  root?: string;
};

const KIND_ORDER: PackageSearchKind[] = ['capability', 'skill', 'provider', 'channel'];

function emptyCounts(): Record<PackageSearchKind, number> {
  return { capability: 0, skill: 0, provider: 0, channel: 0 };
}

function toSearchText(...values: unknown[]): string {
  const parts: string[] = [];
  for (const value of values) {
    if (typeof value === 'string') {
      parts.push(value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string') parts.push(item);
      }
    }
  }
  return parts.join(' ').toLowerCase();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * One search across every package kind the contract knows about:
 * capabilities (curated catalog), skills, providers and channels all
 * answer the same query so each surface (CLI, agent, Desktop, MCP,
 * ACP) can share a single catalog entry point.
 */
export class PackageCatalogSearchService {
  private readonly sources: CatalogSearchSources;
  private readonly root: string | undefined;

  constructor(runtime: PackageCatalogSearchRuntime = {}) {
    this.root = runtime.root;
    this.sources = {
      curatedMarketplace: runtime.curatedMarketplace ?? new PluginCuratedMarketplaceService(),
      skillCatalog: runtime.skillCatalog ?? new SkillRemoteCatalogService(),
      providerRegistry: runtime.providerRegistry ?? new ProviderCatalogRegistry(),
      channelRegistry: runtime.channelRegistry ?? new GatewayChannelRegistryService(),
    };
  }

  public search(query: string): PackageCatalogSearchResult {
    const needle = query.trim().toLowerCase();
    const counts = emptyCounts();
    const findings: string[] = [];
    if (!needle) {
      return { ok: false, query, rows: [], counts, findings: ['A search query is required.'] };
    }

    const rows: PackageSearchRow[] = [];

    try {
      const curated = this.sources.curatedMarketplace.list(this.root ? { root: this.root } : {});
      for (const entry of curated.entries) {
        const text = toSearchText(entry.id, entry.name, entry.summary, entry.description, entry.tags);
        if (!text.includes(needle)) continue;
        rows.push({
          kind: 'capability',
          id: entry.id,
          name: entry.name,
          description: entry.summary || entry.description,
          tags: entry.tags,
          source: 'plugin-catalog',
        });
      }
    } catch (error: unknown) {
      findings.push(`capability catalog unavailable: ${errorMessage(error)}`);
    }

    try {
      const skills = this.sources.skillCatalog.list(this.root ? { root: this.root } : {});
      for (const entry of skills.entries) {
        const text = toSearchText(entry.id, entry.name, entry.summary, entry.description, entry.tags);
        if (!text.includes(needle)) continue;
        rows.push({
          kind: 'skill',
          id: entry.id,
          name: entry.name,
          description: entry.summary || entry.description,
          tags: entry.tags,
          source: entry.source,
        });
      }
    } catch (error: unknown) {
      findings.push(`skill catalog unavailable: ${errorMessage(error)}`);
    }

    try {
      for (const provider of this.sources.providerRegistry.getAll()) {
        const text = toSearchText(provider.id, provider.name, provider.category, provider.protocol);
        if (!text.includes(needle)) continue;
        rows.push({
          kind: 'provider',
          id: provider.id,
          name: provider.name,
          source: 'provider-catalog',
        });
      }
    } catch (error: unknown) {
      findings.push(`provider catalog unavailable: ${errorMessage(error)}`);
    }

    try {
      for (const channel of this.sources.channelRegistry.listChannels()) {
        const text = toSearchText(channel.id, channel.label, channel.transport, channel.notes);
        if (!text.includes(needle)) continue;
        rows.push({
          kind: 'channel',
          id: channel.id,
          name: channel.label,
          description: channel.notes.join('; ') || undefined,
          source: 'gateway',
        });
      }
    } catch (error: unknown) {
      findings.push(`channel catalog unavailable: ${errorMessage(error)}`);
    }

    const kindRank = new Map(KIND_ORDER.map((kind, index) => [kind, index]));
    rows.sort((a, b) => {
      const rank = (kindRank.get(a.kind) ?? 0) - (kindRank.get(b.kind) ?? 0);
      if (rank !== 0) return rank;
      return a.name.localeCompare(b.name);
    });
    for (const row of rows) {
      counts[row.kind] += 1;
    }

    return { ok: true, query: needle, rows, counts, findings };
  }
}
