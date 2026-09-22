/**
 * Curated plugin catalog service.
 * Reads the repository plugin-catalog directory and returns a normalized view.
 */
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'yaml';

export type PluginCatalogEntry = {
  name: string;
  description?: string;
  maintainer?: string;
  tier?: string;
  category?: string;
  version?: string;
  repo: string;
  sha: string;
  capabilities?: string[];
  permissions?: string[];
};

export type PluginCatalog = {
  entries: PluginCatalogEntry[];
  removedCount: number;
};

export class PluginCatalogService {
  private readonly root: string;

  constructor(options: { root?: string } = {}) {
    this.root = options.root || path.resolve(process.cwd(), 'plugin-catalog');
  }

  public read(): PluginCatalog {
    if (!fs.existsSync(this.root)) {
      return { entries: [], removedCount: 0 };
    }

    const files = fs.readdirSync(this.root).filter((f) => f.endsWith('.yaml'));
    const entries: PluginCatalogEntry[] = [];
    let removedCount = 0;

    for (const file of files) {
      const raw = yaml.parse(fs.readFileSync(path.join(this.root, file), 'utf8')) as Record<string, unknown>;
      if (!raw || typeof raw !== 'object') continue;

      if (file === 'removed.yaml') {
        if (Array.isArray((raw as any).removed)) removedCount += ((raw as any).removed as unknown[]).length;
        continue;
      }

      if (!raw.name || typeof raw.name !== 'string') continue;
      if (!raw.repo || typeof raw.repo !== 'string') continue;

      entries.push({
        name: raw.name,
        description: typeof raw.description === 'string' ? raw.description : undefined,
        maintainer: typeof raw.maintainer === 'string' ? raw.maintainer : undefined,
        tier: typeof raw.tier === 'string' ? raw.tier : undefined,
        category: typeof raw.category === 'string' ? raw.category : undefined,
        version: typeof raw.version === 'string' ? raw.version : undefined,
        repo: raw.repo,
        sha: typeof raw.sha === 'string' ? raw.sha : '',
        capabilities: Array.isArray(raw.capabilities) ? raw.capabilities.map(String) : undefined,
        permissions: Array.isArray(raw.permissions) ? raw.permissions.map(String) : undefined,
      });
    }

    return { entries, removedCount };
  }

  public getByName(name: string): PluginCatalogEntry | null {
    return this.read().entries.find((e) => e.name.toLowerCase() === name.toLowerCase()) || null;
  }
}
