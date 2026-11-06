import { FuzzyNodeMatcherAdapter } from '../../src/shared/infrastructure/memory/FuzzyNodeMatcherAdapter.js';
import { type GraphNode } from '../../src/domain/memory/infrastructure/graph/types.js';

function node(overrides: Partial<GraphNode> = {}): GraphNode {
  return {
    id: 'n1',
    label: 'Session search index',
    category: 'technology',
    description: 'Full-text recall over continuums',
    properties: {},
    weight: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('FuzzyNodeMatcherAdapter', () => {
  const adapter = new FuzzyNodeMatcherAdapter();

  it('delegates exact and partial matches with descending scores', () => {
    expect(adapter.match(node(), { keyword: 'session search index' }).score).toBe(1.0);
    const partial = adapter.match(node(), { keyword: 'search' });
    expect(partial.matched).toBe(true);
    expect(partial.score).toBeLessThan(1.0);
  });

  it('matches description hits below label hits', () => {
    const labelHit = adapter.match(node(), { keyword: 'search' }).score;
    const descHit = adapter.match(node(), { keyword: 'continuums' }).score;
    expect(descHit).toBeGreaterThan(0);
    expect(descHit).toBeLessThan(labelHit);
  });

  it('rejects unrelated keywords and matches empty queries', () => {
    expect(adapter.match(node(), { keyword: 'quasar dynamo' }).matched).toBe(false);
    expect(adapter.match(node(), {}).matched).toBe(true);
  });

  it('exposes a portable matcher without graph imports', () => {
    expect(adapter.matchPortable({ label: 'Alpha' }, { keyword: 'alpha' }).matched).toBe(true);
    expect(adapter.matchPortable({ label: 'Alpha' }, { keyword: 'omega' }).matched).toBe(false);
  });
});
