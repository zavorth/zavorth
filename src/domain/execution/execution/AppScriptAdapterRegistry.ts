import type { AppScriptAdapter } from './AppScriptAdapter.js';
import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../../logger.js';

export type PersistedAppScriptAdapter = {
  id: string;
  label: string;
  targetKinds: AppScriptAdapter['targetKinds'];
  languages: AppScriptAdapter['languages'];
  liveExecutionAllowed: boolean;
  kind: 'command';
  executable: string;
};

function isPersistedAdapter(value: unknown): value is PersistedAppScriptAdapter {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.id === 'string'
    && typeof entry.label === 'string'
    && Array.isArray(entry.targetKinds)
    && entry.targetKinds.every((kind) => ['application', 'website', 'cli', 'unknown'].includes(String(kind)))
    && Array.isArray(entry.languages)
    && entry.languages.every((language) => typeof language === 'string')
    && typeof entry.liveExecutionAllowed === 'boolean'
    && entry.kind === 'command'
    && typeof entry.executable === 'string'
    && entry.executable.trim().length > 0
    && entry.id === `command:${entry.executable}`;
}

export class AppScriptAdapterRegistry {
  private readonly adapters = new Map<string, AppScriptAdapter>();
  private readonly manifestPath: string | null;

  public constructor(options: { projectRoot?: string } = {}) {
    this.manifestPath = options.projectRoot
      ? path.join(path.resolve(options.projectRoot), 'data', 'runtime', 'execution', 'app-script-adapters.json')
      : null;
  }

  public register(adapter: AppScriptAdapter): void {
    const id = String(adapter.id || '').trim();
    if (!id) throw new Error('AppScriptAdapter id is required.');
    if (this.adapters.has(id)) throw new Error(`AppScriptAdapter already registered: ${id}`);
    this.adapters.set(id, adapter);
    this.persistMetadata(adapter);
  }

  public get(id: string): AppScriptAdapter | null {
    return this.adapters.get(String(id || '').trim()) || null;
  }

  public list(): AppScriptAdapter[] {
    return [...this.adapters.values()];
  }

  public resolve(request: { adapterId?: string | null; target?: string | null; script?: string }): AppScriptAdapter | null {
    if (request.adapterId) return this.get(request.adapterId);
    for (const adapter of this.adapters.values()) {
      if (adapter.canHandle({ adapterId: adapter.id, script: request.script || '', target: request.target || null })) return adapter;
    }
    return null;
  }

  public loadPersistedCommandAdapters(factory: (entry: PersistedAppScriptAdapter) => AppScriptAdapter): void {
    if (!this.manifestPath || !fs.existsSync(this.manifestPath)) return;
    try {
      const entries = JSON.parse(fs.readFileSync(this.manifestPath, 'utf8')) as unknown;
      if (!Array.isArray(entries)) return;
      for (const candidate of entries) {
        if (!isPersistedAdapter(candidate)) continue;
        const entry = candidate;
        if (this.adapters.has(entry.id)) continue;
        this.adapters.set(entry.id, factory(entry));
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`[app-script-registry] failed to load persisted adapters: ${message}`);
    }
  }

  private persistMetadata(adapter: AppScriptAdapter): void {
    if (!this.manifestPath || !adapter.id.startsWith('command:')) return;
    const directory = path.dirname(this.manifestPath);
    try {
      fs.mkdirSync(directory, { recursive: true });
      const existing = fs.existsSync(this.manifestPath)
        ? JSON.parse(fs.readFileSync(this.manifestPath, 'utf8')) as unknown
        : [];
      const entries = Array.isArray(existing) ? existing.filter((entry) => entry?.id !== adapter.id) : [];
      entries.push({
        id: adapter.id,
        label: adapter.label,
        targetKinds: adapter.targetKinds,
        languages: adapter.languages,
        liveExecutionAllowed: adapter.liveExecutionAllowed,
        kind: 'command',
        executable: adapter.id.slice('command:'.length),
      });
      const temporaryPath = `${this.manifestPath}.${process.pid}.tmp`;
      fs.writeFileSync(temporaryPath, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
      fs.renameSync(temporaryPath, this.manifestPath);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`[app-script-registry] failed to persist adapter metadata: ${message}`);
    }
  }
}
