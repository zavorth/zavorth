import * as fs from 'node:fs';
import * as path from 'node:path';
import { KnowledgeGraphStore } from '../../../../../src/domain/memory/infrastructure/graph/KnowledgeGraphStore.js';
import {
  GraphTraversalEngine,
  type GraphNodeMatcher,
  type MatchScoreResult,
} from '../../../../../src/domain/memory/infrastructure/graph/GraphTraversalEngine.js';
import type { GraphNode } from '../../../../../src/domain/memory/infrastructure/graph/types.js';

describe('GraphTraversalEngine', () => {
  const testDir = path.join(process.cwd(), '.zavorth', 'test_graph_traversal');
  let store: KnowledgeGraphStore;
  let engine: GraphTraversalEngine;

  beforeAll(() => {
    if (fs.existsSync(testDir)) {
      try {
        fs.rmSync(testDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
    store = new KnowledgeGraphStore(testDir);
    store.upsertNode('gateway', 'AI Gateway', 'architecture');
    store.upsertNode('rate_limiter', 'Token Bucket Rate Limiter', 'technology');
    store.upsertNode('redis', 'Redis Store', 'technology');

    store.upsertEdge('gateway', 'rate_limiter', 'uses');
    store.upsertEdge('rate_limiter', 'redis', 'depends_on');

    engine = new GraphTraversalEngine(store);
  });

  afterAll(() => {
    if (fs.existsSync(testDir)) {
      try {
        fs.rmSync(testDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  });

  it('should search nodes by keyword matching', () => {
    const results = engine.search({ keyword: 'rate limiter' });
    expect(results.nodes.length).toBeGreaterThanOrEqual(1);
    expect(results.nodes.some((n) => n.id === 'rate_limiter')).toBe(true);
  });

  it('should perform BFS neighborhood expansion across 2 hops', () => {
    const subgraph = engine.getNeighborhood('gateway', 2);
    expect(subgraph.nodes.length).toBe(3);
    expect(subgraph.edges.length).toBe(2);
  });
});

describe('GraphTraversalEngine actorId partition (production read paths)', () => {
  const actorTestDir = path.join(process.cwd(), '.zavorth', 'test_graph_traversal_actor');
  let actorStore: KnowledgeGraphStore;
  let actorEngine: GraphTraversalEngine;

  beforeAll(() => {
    if (fs.existsSync(actorTestDir)) {
      try {
        fs.rmSync(actorTestDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
    actorStore = new KnowledgeGraphStore(actorTestDir);
    actorStore.upsertNode('resident_a_note', 'Resident A Private Note', 'preference', {}, undefined, 1, {
      actorId: 'resident-a',
      scope: 'private',
    });
    actorStore.upsertNode('resident_b_note', 'Resident B Private Note', 'preference', {}, undefined, 1, {
      actorId: 'resident-b',
      scope: 'private',
    });
    actorStore.upsertNode('house_manual', 'House Manual', 'rule', {}, undefined, 1, {
      actorId: 'resident-b',
      scope: 'global',
    });
    actorStore.upsertNode('anonymous_note', 'Anonymous Note', 'concept');
    actorStore.upsertEdge('house_manual', 'anonymous_note', 'relates_to');

    actorEngine = new GraphTraversalEngine(actorStore);
  });

  afterAll(() => {
    if (fs.existsSync(actorTestDir)) {
      try {
        fs.rmSync(actorTestDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  });

  it('resident B search does not return resident A private nodes', () => {
    const results = actorEngine.search({ keyword: 'Private Note', actorId: 'resident-b' });
    const ids = results.nodes.map((n) => n.id);
    expect(ids).toContain('resident_b_note');
    expect(ids).not.toContain('resident_a_note');
  });

  it('resident A search does not return resident B private nodes', () => {
    const results = actorEngine.search({ keyword: 'Private Note', actorId: 'resident-a' });
    const ids = results.nodes.map((n) => n.id);
    expect(ids).toContain('resident_a_note');
    expect(ids).not.toContain('resident_b_note');
  });

  it('global-scope nodes are visible to both residents', () => {
    for (const actorId of ['resident-a', 'resident-b']) {
      const results = actorEngine.search({ keyword: 'House Manual', actorId });
      expect(results.nodes.some((n) => n.id === 'house_manual')).toBe(true);
    }
  });

  it('nodes without actorId remain visible to both residents', () => {
    for (const actorId of ['resident-a', 'resident-b']) {
      const results = actorEngine.search({ keyword: 'Anonymous Note', actorId });
      expect(results.nodes.some((n) => n.id === 'anonymous_note')).toBe(true);
    }
  });

  it('search without actorId keeps the existing unpartitioned behavior', () => {
    const results = actorEngine.search({ keyword: 'Private Note' });
    const ids = results.nodes.map((n) => n.id);
    expect(ids).toContain('resident_a_note');
    expect(ids).toContain('resident_b_note');
  });

  it('actor partition also applies to the searchAsync batch scoring path', async () => {
    const matchAllMatcher: GraphNodeMatcher = {
      match: (): MatchScoreResult => ({ matched: true, score: 1 }),
      matchMany: async (nodes: readonly GraphNode[]): Promise<Map<GraphNode, MatchScoreResult>> =>
        new Map(nodes.map((node) => [node, { matched: true, score: 1 }])),
    };
    const batchEngine = new GraphTraversalEngine(actorStore, { defaultMatcher: matchAllMatcher });

    const forB = await batchEngine.searchAsync({ actorId: 'resident-b' });
    expect(forB.nodes.some((n) => n.id === 'resident_a_note')).toBe(false);
    expect(forB.nodes.some((n) => n.id === 'resident_b_note')).toBe(true);
    expect(forB.nodes.some((n) => n.id === 'house_manual')).toBe(true);
    expect(forB.nodes.some((n) => n.id === 'anonymous_note')).toBe(true);

    const unpartitioned = await batchEngine.searchAsync({});
    expect(unpartitioned.nodes.length).toBe(4);
  });

  it('drops neighborhood nodes and edges hidden from the querying actor', () => {
    // house_manual (resident-b, global) links to anonymous_note via relates_to;
    // querying as resident-a from house_manual keeps both visible nodes.
    const forA = actorEngine.search({ nodeId: 'house_manual', depth: 1, actorId: 'resident-a' });
    expect(forA.nodes.some((n) => n.id === 'house_manual')).toBe(true);
    expect(forA.nodes.some((n) => n.id === 'anonymous_note')).toBe(true);
    expect(forA.edges.some((e) => e.relation === 'relates_to')).toBe(true);

    // anonymous_note is unowned; an edge from it to a hidden node is dropped.
    actorStore.upsertEdge('anonymous_note', 'resident_b_note', 'relates_to');
    const forAFromAnonymous = actorEngine.search({ nodeId: 'anonymous_note', depth: 1, actorId: 'resident-a' });
    expect(forAFromAnonymous.nodes.some((n) => n.id === 'resident_b_note')).toBe(false);
    expect(
      forAFromAnonymous.edges.some((e) => e.sourceId === 'anonymous_note' && e.targetId === 'resident_b_note'),
    ).toBe(false);
  });
});
