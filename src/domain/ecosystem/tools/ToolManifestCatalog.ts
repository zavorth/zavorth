import type { ToolDefinition } from '../../providers/domain/ports/ILanguageModelProvider.js';
import type { BaseTool } from './BaseTool.js';
import type { ToolEffectClass } from './ToolDeclarativeMetadata.js';

export type LazyToolLoader = () => Promise<BaseTool>;

export interface ToolManifestEntry {
  readonly name: string;
  readonly description: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly effectClass: ToolEffectClass;
  readonly parameters: ToolDefinition['parameters'];
  readonly loader?: LazyToolLoader;
}

/**
 * Lightweight static tool manifest decoupled from concrete `BaseTool` classes
 * and heavy optional SDK imports (`pdfjs-dist`, `playwright`, `pptxgenjs`,
 * `@whiskeysockets/baileys`, `jsdom`). Feeds on-demand discovery and security
 * checks at cold boot without evaluating heavy module graphs.
 */
export class ToolManifestCatalog {
  private readonly manifests = new Map<string, ToolManifestEntry>();
  private readonly loadedTools = new Map<string, BaseTool>();
  private readonly inflightLoads = new Map<string, Promise<BaseTool | null>>();

  public registerManifest(entry: ToolManifestEntry): void {
    const key = entry.name.trim().toLowerCase();
    if (!key) {
      throw new Error('Tool manifest name must be non-empty.');
    }
    this.manifests.set(key, entry);
  }

  public getManifest(name: string): ToolManifestEntry | null {
    return this.manifests.get(name.trim().toLowerCase()) ?? null;
  }

  public listManifests(): readonly ToolManifestEntry[] {
    return [...this.manifests.values()];
  }

  public hasManifest(name: string): boolean {
    return this.manifests.has(name.trim().toLowerCase());
  }

  public isLoaded(name: string): boolean {
    return this.loadedTools.has(name.trim().toLowerCase());
  }

  public async resolveTool(name: string): Promise<BaseTool | null> {
    const key = name.trim().toLowerCase();
    const cached = this.loadedTools.get(key);
    if (cached) {
      return cached;
    }
    const manifest = this.manifests.get(key);
    if (!manifest?.loader) {
      return null;
    }
    const inflight = this.inflightLoads.get(key);
    if (inflight) {
      return inflight;
    }
    const promise = manifest
      .loader()
      .then((tool) => {
        this.loadedTools.set(key, tool);
        return tool;
      })
      .finally(() => {
        this.inflightLoads.delete(key);
      });
    this.inflightLoads.set(key, promise);
    return promise;
  }

  public clear(): void {
    this.manifests.clear();
    this.loadedTools.clear();
    this.inflightLoads.clear();
  }
}
