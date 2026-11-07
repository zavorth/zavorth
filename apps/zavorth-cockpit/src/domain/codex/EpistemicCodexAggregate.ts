import { type MemoryAnchor, type AnchorCategory, createMemoryAnchor } from './MemoryAnchor';
import type { KnowledgeCorpusStore } from './KnowledgeCorpusStore';

export interface EpistemicCodexState {
  readonly corpus: KnowledgeCorpusStore;
  readonly anchors: readonly MemoryAnchor[];
  readonly selectedCategory?: AnchorCategory;
  readonly searchQuery: string;
}

export class EpistemicCodexAggregate {
  private _state: EpistemicCodexState;

  constructor(initialState?: Partial<EpistemicCodexState>) {
    this._state = {
      corpus: initialState?.corpus ?? {
        corpusId: 'crp_sovereign_episteme',
        title: 'Zavorth Sovereign Epistemic Knowledge Vault',
        totalVectors: 1420,
        documents: [
          {
            id: 'doc_1',
            path: 'docs/architecture/sovereign-ddd.md',
            title: 'Sovereign DDD Layering & Ports Invariants',
            tokenCount: 4210,
            indexedChunks: 18,
            lastIndexedAt: Date.now() - 3600000 * 24,
            status: 'indexed',
          },
          {
            id: 'doc_2',
            path: 'docs/rules/clean-code-standards.md',
            title: 'English-First & Zero Any Ruleset',
            tokenCount: 2890,
            indexedChunks: 12,
            lastIndexedAt: Date.now() - 3600000 * 12,
            status: 'indexed',
          },
          {
            id: 'doc_3',
            path: 'docs/harness/agent-runtime-event-bus.md',
            title: 'Harness Event Protocol & SSE Streaming Contract',
            tokenCount: 5120,
            indexedChunks: 22,
            lastIndexedAt: Date.now() - 3600000 * 4,
            status: 'indexed',
          },
        ],
        lastOptimizedAt: Date.now() - 3600000 * 2,
      },
      anchors: initialState?.anchors ?? [
        createMemoryAnchor(
          'architecture',
          'Hexagonal Inversion of Control',
          'Core business domain must never depend directly on presentation frameworks or network transports. All IO occurs via Ports and pluggable Adapters.',
          'docs/architecture/sovereign-ddd.md',
          { confidenceScore: 0.98 },
        ),
        createMemoryAnchor(
          'domain_rule',
          'Strict Static Typing Invariant',
          'Untyped dynamic casting and unvalidated payloads are strictly prohibited across all codebase layers. All external boundary payloads must pass through Zod schemas.',
          'docs/rules/clean-code-standards.md',
          { confidenceScore: 0.99 },
        ),
        createMemoryAnchor(
          'convention',
          '100% English-First Ubiquitous Language',
          'All types, variables, comments, files, and commits must be in English. Multilingual user interfaces must strictly consume external i18n localization catalogs.',
          'docs/rules/clean-code-standards.md',
          { confidenceScore: 0.96 },
        ),
        createMemoryAnchor(
          'fact',
          'Prism Dynamic Widget Sandboxing',
          'Dynamic widgets render inside isolated evaluation contexts with strict communication via the Sovereign Intent Bus.',
          'docs/harness/agent-runtime-event-bus.md',
          { confidenceScore: 0.93 },
        ),
      ],
      selectedCategory: initialState?.selectedCategory,
      searchQuery: initialState?.searchQuery ?? '',
    };
  }

  public get state(): EpistemicCodexState {
    return this._state;
  }

  public get anchors(): readonly MemoryAnchor[] {
    const query = this._state.searchQuery.toLowerCase().trim();
    return this._state.anchors.filter((a) => {
      if (this._state.selectedCategory && a.category !== this._state.selectedCategory) {
        return false;
      }
      if (query) {
        return (
          a.title.toLowerCase().includes(query) ||
          a.snippet.toLowerCase().includes(query) ||
          a.sourceDocument.toLowerCase().includes(query)
        );
      }
      return true;
    });
  }

  public setCategoryFilter(category: AnchorCategory | undefined): void {
    this._state = {
      ...this._state,
      selectedCategory: category,
    };
  }

  public setSearchQuery(query: string): void {
    this._state = {
      ...this._state,
      searchQuery: query,
    };
  }

  public addAnchor(category: AnchorCategory, title: string, snippet: string, sourceDocument: string): MemoryAnchor {
    const anchor = createMemoryAnchor(category, title, snippet, sourceDocument);
    this._state = {
      ...this._state,
      anchors: [anchor, ...this._state.anchors],
    };
    return anchor;
  }
}
