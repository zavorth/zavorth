import { EmbeddingNodeMatcherAdapter } from '../../src/shared/infrastructure/memory/EmbeddingNodeMatcherAdapter.js';
import { FuzzyNodeMatcherAdapter } from '../../src/shared/infrastructure/memory/FuzzyNodeMatcherAdapter.js';
import { type GraphNode } from '../../src/domain/memory/infrastructure/graph/types.js';
import { MemoryGraphConsolidator } from '../../src/domain/memory/infrastructure/graph/MemoryGraphConsolidator.js';
import { KnowledgeGraphStore } from '../../src/domain/memory/infrastructure/graph/KnowledgeGraphStore.js';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

function node(id: string, label: string, description?: string): GraphNode {
  return {
    id,
    label,
    category: 'technology',
    description,
    properties: {},
    weight: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('EmbeddingNodeMatcherAdapter', () => {
  it('blends cosine from a fake backend with lexical fuzzy scoring', async () => {
    const nodes = [node('a', 'session index'), node('b', 'quasar dynamo')];
    const backend = {
      generateBatch: async (texts: string[]) => {
        // deterministic toy vectors: query and node a share direction, b does not
        return texts.map((text) => (text.includes('session') ? [1, 0] : [0, 1]));
      },
    };
    const matcher = new EmbeddingNodeMatcherAdapter(backend);
    const scores = await matcher.matchMany(nodes, { keyword: 'session' });
    expect(scores.get(nodes[0])?.matched).toBe(true);
    expect((scores.get(nodes[0])?.score ?? 0)).toBeGreaterThan(scores.get(nodes[1])?.score ?? 0);
    expect(scores.get(nodes[1])?.matched).toBe(false);
  });

  it('falls back to lexical matching when the embedding backend throws', async () => {
    const nodes = [node('a', 'session index')];
    const warnings: string[] = [];
    const matcher = new EmbeddingNodeMatcherAdapter(
      { generateBatch: async () => { throw new Error('no backend'); } },
      { logger: { warn: (msg) => warnings.push(msg) } },
    );
    const scores = await matcher.matchMany(nodes, { keyword: 'session' });
    expect(scores.get(nodes[0])?.matched).toBe(true);
    expect(warnings.length).toBe(1);
  });

  it('exposes only the synchronous fuzzy match without the port', () => {
    const adapter = new EmbeddingNodeMatcherAdapter({ generateBatch: async () => [] });
    expect(adapter.match(node('a', 'alpha'), { keyword: 'alpha' }).matched).toBe(true);
  });
});

describe('KnowledgeGraphFactStoreAdapter via ConsolidateFactsUseCase', () => {
  let tmpDir: string;
  let store: KnowledgeGraphStore;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-graph-adapter-'));
    store = new KnowledgeGraphStore(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('produces the same stats as the legacy batch path', async () => {
    const consolidator = new MemoryGraphConsolidator(store);
    const result = await consolidator.extractAndConsolidateSemantic(
      'Zavorth uses SQLite.\nSchemaMigration precedes Deployment.\n',
    );
    expect(result.factsProcessed).toBe(2);
    expect(result.nodesAdded).toBeGreaterThanOrEqual(3);
    expect(result.edgesAdded).toBe(2);
  });

  it('drops LLM facts outside the schema contract and keeps valid ones', async () => {
    const llmEngine = {
      completePrompt: async () => JSON.stringify([
        { subject: 'NewEngine', subjectCategory: 'decision', relation: 'invalidates', object: 'OldEngine', objectCategory: 'decision' },
        { subject: 'BadFact', subjectCategory: 'nonsense', relation: 'exploits', object: 'X', objectCategory: 'rule' },
      ]),
    };
    const consolidator = new MemoryGraphConsolidator(store, { llmEngine });
    const result = await consolidator.extractAndConsolidateSemantic('anything');
    expect(result.factsProcessed).toBe(1);
    const ids = store.getAllNodes().map((n) => n.id);
    expect(ids).toContain('newengine');
    expect(ids).not.toContain('badfact');
  });
});

describe('Port adapters share fuzzy semantics', () => {
  it('fuzzy adapter and embedding adapter agree on exact label matches', async () => {
    const nodes = [node('a', 'session index')];
    const fuzzy = new FuzzyNodeMatcherAdapter();
    const embedding = new EmbeddingNodeMatcherAdapter({ generateBatch: async (t) => t.map(() => [1, 0]) });
    const scores = await embedding.matchMany(nodes, { keyword: 'session index' });
    expect(scores.get(nodes[0])?.score).toBeGreaterThanOrEqual(fuzzy.match(nodes[0], { keyword: 'session index' }).score);
  });
});
