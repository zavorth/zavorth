import { ConsolidateFactsUseCase } from '../../src/domain/memory/application/ConsolidateFactsUseCase.js';
import type { SemanticFact } from '../../src/domain/memory/domain/SemanticFactPorts.js';
import type { FactStorePort } from '../../src/domain/memory/domain/GraphStorePorts.js';

const FACT: SemanticFact = {
  subject: 'Zavorth',
  subjectCategory: 'technology',
  relation: 'uses',
  object: 'SQLite',
  objectCategory: 'technology',
};

function store(): FactStorePort & { calls: SemanticFact[] } {
  const calls: SemanticFact[] = [];
  return {
    calls,
    persistFact: (fact: SemanticFact) => {
      calls.push(fact);
      return { nodeAId: 'a', nodeBId: 'b', edgeId: 'e' };
    },
  };
}

describe('ConsolidateFactsUseCase', () => {
  it('extracts and persists facts with a consolidation event', async () => {
    const fakeStore = store();
    const useCase = new ConsolidateFactsUseCase({
      extractor: { extractFacts: () => [FACT] },
      store: fakeStore,
    });
    const result = await useCase.consolidate('Zavorth uses SQLite.');
    expect(result.facts).toEqual([FACT]);
    expect(result.refs.length).toBe(1);
    expect(result.events).toEqual([{ type: 'facts-consolidated', count: 1 }]);
    expect(fakeStore.calls).toEqual([FACT]);
  });

  it('degrades honestly without a store', async () => {
    const useCase = new ConsolidateFactsUseCase({ extractor: { extractFacts: () => [FACT] } });
    const result = await useCase.consolidate('Zavorth uses SQLite.');
    expect(result.refs).toEqual([]);
    expect(result.events[0].type).toBe('facts-pending');
  });
});
