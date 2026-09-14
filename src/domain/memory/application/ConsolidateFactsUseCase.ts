import type {
  SemanticFact,
  SemanticFactExtractorPort,
} from '../domain/SemanticFactPorts.js';
import type {
  FactStorePort,
  MemoryDomainEvent,
  PersistedFactRef,
} from '../domain/GraphStorePorts.js';

export type ConsolidateFactsResult = {
  facts: SemanticFact[];
  refs: PersistedFactRef[];
  events: MemoryDomainEvent[];
};

type ConsolidateFactsRuntime = {
  extractor: SemanticFactExtractorPort;
  store?: FactStorePort | null;
};

/** Extracts semantic facts from text and persists them through the injected store. */
export class ConsolidateFactsUseCase {
  private readonly extractor: SemanticFactExtractorPort;
  private readonly store: FactStorePort | null;

  constructor(runtime: ConsolidateFactsRuntime) {
    this.extractor = runtime.extractor;
    this.store = runtime.store || null;
  }

  public async consolidate(text: string): Promise<ConsolidateFactsResult> {
    const facts = [...(await this.extractor.extractFacts(text))];
    const store = this.store;
    if (!store) {
      return {
        facts,
        refs: [],
        events: [{ type: 'facts-pending', count: facts.length, reason: 'No fact store was injected.' }],
      };
    }
    const refs = facts.map((fact) => store.persistFact(fact));
    return { facts, refs, events: [{ type: 'facts-consolidated', count: facts.length }] };
  }
}
