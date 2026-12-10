/**
 * Bundled curated plugin catalog reader.
 * Single source of truth: plugins/catalog/zavorth-curated.json
 * (schema zavorth.plugin-catalog.v1). Pure JSON, no YAML dependency.
 */
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { logger } from '../../../logger.js';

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
      this.readUnified().entries.find(
        (entry) => entry.id.toLowerCase() === target || entry.name.toLowerCase() === target,
      ) || null
    );
  }

  public readUnified(): PluginCatalog {
    const curated = this.read();
    const seen = new Set(curated.entries.map((e) => e.id.toLowerCase()));
    const merged: PluginCatalogEntry[] = [...curated.entries];

    const yamlDir = path.join(this.projectRoot, 'plugin-catalog');
    if (this.existsSync(yamlDir)) {
      const files = fs.readdirSync(yamlDir).filter(
        (file) => (file.endsWith('.yaml') || file.endsWith('.yml')) && file !== 'removed.yaml',
      );
      for (const file of files) {
        try {
          const parsed = yaml.load(this.readFileSync(path.join(yamlDir, file), 'utf8'));
          const items = Array.isArray(parsed)
            ? parsed
            : parsed && typeof parsed === 'object' && Array.isArray((parsed as { plugins?: unknown[] }).plugins)
              ? (parsed as { plugins: unknown[] }).plugins
              : parsed && typeof parsed === 'object' && Array.isArray((parsed as { entries?: unknown[] }).entries)
                ? (parsed as { entries: unknown[] }).entries
                : [parsed];
          for (const item of items) {
            const normalized = normalizeCatalogEntry(item);
            if (normalized && !seen.has(normalized.id.toLowerCase())) {
              seen.add(normalized.id.toLowerCase());
              merged.push(normalized);
            }
          }
        } catch (error) { logger.debug('Skip malformed optional YAML catalog entry.', error); }
      }
    }

    return {
      schemaVersion: curated.schemaVersion ?? PLUGIN_CATALOG_SCHEMA_VERSION,
      entries: merged,
    };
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
