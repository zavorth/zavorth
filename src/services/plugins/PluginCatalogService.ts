/**
 * Bundled curated plugin catalog reader.
 * Single source of truth: plugins/catalog/zavorth-curated.json
 * (schema zavorth.plugin-catalog.v1). Pure JSON, no YAML dependency.
 */
import fs from 'node:fs';
import path from 'node:path';

export const PLUGIN_CATALOG_SCHEMA_VERSION = 'zavorth.plugin-catalog.v1';

export type PluginCatalogEntry = {
  id: string;
  name: string;
  version: string;
  summary: string;
  category?: string;
  tags: string[];
  tier?: string;
  source: string;
  hash?: string;
};

export type PluginCatalog = {
  schemaVersion: string | null;
  entries: PluginCatalogEntry[];
};

export type PluginCatalogRuntime = {
  projectRoot?: string;
  existsSync?: typeof fs.existsSync;
  readFileSync?: typeof fs.readFileSync;
};

export class PluginCatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PluginCatalogError';
  }
}

export class PluginCatalogService {
  private readonly projectRoot: string;
  private readonly existsSync: typeof fs.existsSync;
  private readonly readFileSync: typeof fs.readFileSync;

  constructor(runtime: PluginCatalogRuntime = {}) {
    this.projectRoot = path.resolve(runtime.projectRoot || process.cwd());
    this.existsSync = runtime.existsSync || fs.existsSync.bind(fs);
    this.readFileSync = runtime.readFileSync || fs.readFileSync.bind(fs);
  }

  public catalogPath(): string {
    return path.join(this.projectRoot, 'plugins', 'catalog', 'zavorth-curated.json');
  }

  public read(): PluginCatalog {
    const filePath = this.catalogPath();
    if (!this.existsSync(filePath)) {
      return { schemaVersion: null, entries: [] };
    }

    const raw = JSON.parse(this.readFileSync(filePath, 'utf8')) as {
      schemaVersion?: unknown;
      entries?: unknown;
    };
    if (
      typeof raw.schemaVersion === 'string' &&
      raw.schemaVersion !== PLUGIN_CATALOG_SCHEMA_VERSION
    ) {
      throw new PluginCatalogError(
        `Unsupported catalog schema "${raw.schemaVersion}" (expected ${PLUGIN_CATALOG_SCHEMA_VERSION})`,
      );
    }

    const entries = (Array.isArray(raw.entries) ? raw.entries : [])
      .map((item) => normalizeCatalogEntry(item))
      .filter((entry): entry is PluginCatalogEntry => entry !== null);

    return {
      schemaVersion: typeof raw.schemaVersion === 'string' ? raw.schemaVersion : null,
      entries,
    };
  }

  public getById(id: string): PluginCatalogEntry | null {
    const target = String(id || '').trim().toLowerCase();
    if (!target) return null;
    return (
      this.read().entries.find(
        (entry) => entry.id.toLowerCase() === target || entry.name.toLowerCase() === target,
      ) || null
    );
  }
}

function normalizeCatalogEntry(item: unknown): PluginCatalogEntry | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const record = item as Record<string, unknown>;

  const id = typeof record.id === 'string' ? record.id.trim() : '';
  const name = typeof record.name === 'string' ? record.name.trim() : '';
  const source = typeof record.source === 'string' ? record.source.trim() : '';
  if (!id || !name || !source) return null;

  return {
    id,
    name,
    version: typeof record.version === 'string' ? record.version : '1.0.0',
    summary: typeof record.summary === 'string' ? record.summary : '',
    category: typeof record.category === 'string' ? record.category : undefined,
    tags: Array.isArray(record.tags) ? record.tags.map(String) : [],
    tier: typeof record.tier === 'string' ? record.tier : undefined,
    source,
    hash: typeof record.hash === 'string' ? record.hash : undefined,
  };
}
