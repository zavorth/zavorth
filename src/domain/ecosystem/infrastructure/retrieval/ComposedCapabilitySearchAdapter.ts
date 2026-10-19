import type {
  CapabilitySearchOptions,
  DeclarativeCapabilityManifest,
  ICapabilitySearchPort,
  ScoredCapabilityMatch,
} from '../../domain/contracts/ICapabilitySearchPort.js';
import { LocalDeterministicSearchAdapter } from './LocalDeterministicSearchAdapter.js';

export interface ComposedCapabilitySearchAdapterRuntime {
  /** The single real index; defaults to the house offline-first adapter. */
  readonly inner?: ICapabilitySearchPort;
}

/**
 * ComposedCapabilitySearchAdapter (Frente P — production wiring).
 *
 * One shared retrieval index fed by MANY independent writers. The house
 * adapters treat each indexCapabilities batch as the whole corpus, so two
 * writers on one adapter would silently evict each other; the composed
 * adapter fixes the seam: every writer gets an isolated per-source corpus
 * (via forSource), and only THIS adapter ever writes to the real index —
 * always with the UNION of all live corpora. Skills, tool-repair manifests
 * and delegated external capabilities finally live in one shared textual
 * search index without any writer clobbering another.
 */
export class ComposedCapabilitySearchAdapter implements ICapabilitySearchPort {
  private readonly inner: ICapabilitySearchPort;
  private readonly corpora = new Map<string, readonly DeclarativeCapabilityManifest[]>();

  constructor(runtime: ComposedCapabilitySearchAdapterRuntime = {}) {
    this.inner = runtime.inner ?? new LocalDeterministicSearchAdapter();
  }

  /**
   * Scoped sub-port for one writer. Reindexing a batch replaces ONLY this
   * source's corpus; the union that reaches the real index is rebuilt
   * afterwards, so no source can evict another's entries.
   */
  public forSource(sourceKind: string): ICapabilitySearchPort {
    const key = String(sourceKind || '').trim() || 'default';
    return {
      indexCapabilities: async (manifests) => {
        this.corpora.set(key, [...manifests]);
        await this.reindex();
      },
      search: (query: string, options?: CapabilitySearchOptions) => this.search(query, options),
    };
  }

  /** Drop-in ICapabilitySearchPort surface: indexes into the 'default' source. */
  public async indexCapabilities(manifests: readonly DeclarativeCapabilityManifest[]): Promise<void> {
    await this.forSource('default').indexCapabilities(manifests);
  }

  /** Hybrid search over the union of every live corpus. */
  public async search(
    query: string,
    options?: CapabilitySearchOptions,
  ): Promise<readonly ScoredCapabilityMatch[]> {
    return await this.inner.search(query, options);
  }

  /** Observability/test seam: the current corpus of one source. */
  public corpusOf(sourceKind: string): readonly DeclarativeCapabilityManifest[] {
    return this.corpora.get(String(sourceKind || '').trim() || 'default') ?? [];
  }

  /** Observability/test seam: the live sources, deterministic order. */
  public listSources(): readonly string[] {
    return [...this.corpora.keys()];
  }

  private async reindex(): Promise<void> {
    const union: DeclarativeCapabilityManifest[] = [];
    for (const corpus of this.corpora.values()) {
      union.push(...corpus);
    }
    await this.inner.indexCapabilities(union);
  }
}
