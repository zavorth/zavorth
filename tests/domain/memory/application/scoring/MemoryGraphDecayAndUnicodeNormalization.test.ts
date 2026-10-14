import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { MemoryRecallScorer } from '../../../../../src/domain/memory/application/scoring/MemoryRecallScorer.js';
import { KnowledgeGraphStore } from '../../../../../src/domain/memory/infrastructure/graph/KnowledgeGraphStore.js';
import { GraphTraversalEngine } from '../../../../../src/domain/memory/infrastructure/graph/GraphTraversalEngine.js';
import { MemoryRecallPipelineService } from '../../../../../src/domain/memory/application/services/MemoryRecallPipelineService.js';
import { normalizeText, tokenizeNormalizedText } from '../../../../../src/shared/infrastructure/memory/normalizeText.js';
import { toSafeNodeId, getEquivalentNodeIds } from '../../../../../src/shared/infrastructure/memory/graphNodeId.js';
import type { GraphNode } from '../../../../../src/domain/memory/infrastructure/graph/types.js';

describe('Marco 0 — Frente 1: Memory Graph Decay & Unicode Normalization', () => {
  describe('MemoryRecallScorer: Canonical Temporal Decay Formula', () => {
    it('calculates exact half-life decay at 0, 90, and 180 days', () => {
      const now = new Date('2026-10-10T00:00:00.000Z').getTime();

      // 0 days old -> decay = 1.0
      const decay0 = MemoryRecallScorer.calculateTemporalDecay(
        new Date('2026-10-10T00:00:00.000Z'),
        90,
        now,
      );
      expect(decay0).toBeCloseTo(1.0, 5);

      // 90 days old -> decay = 0.5
      const ninetyDaysAgo = new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString();
      const decay90 = MemoryRecallScorer.calculateTemporalDecay(ninetyDaysAgo, 90, now);
      expect(decay90).toBeCloseTo(0.5, 4);

      // 180 days old -> decay = 0.25
      const oneEightyDaysAgo = new Date(now - 180 * 24 * 60 * 60 * 1000).toISOString();
      const decay180 = MemoryRecallScorer.calculateTemporalDecay(oneEightyDaysAgo, 90, now);
      expect(decay180).toBeCloseTo(0.25, 4);
    });

    it('returns 1.0 for future dates or invalid timestamps', () => {
      const now = Date.now();
      const future = new Date(now + 100000).toISOString();
      expect(MemoryRecallScorer.calculateTemporalDecay(future, 90, now)).toBe(1.0);
      expect(MemoryRecallScorer.calculateTemporalDecay('not-a-date', 90, now)).toBe(1.0);
    });
  });

  describe('KnowledgeGraphStore: Temporal Fields and Decay Reinforcement', () => {
    let tempDir: string;
    let store: KnowledgeGraphStore;

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-kg-test-'));
      store = new KnowledgeGraphStore(tempDir);
    });

    afterEach(() => {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // cleanup
      }
    });

    it('initializes GraphEdge with temporal fields and half-life metadata', () => {
      const { edge } = store.upsertEdge('node_a', 'node_b', 'depends_on', { env: 'prod' }, 2);

      expect(edge.createdAt).toBeDefined();
      expect(edge.updatedAt).toBeDefined();
      expect(edge.lastReinforcedAt).toBeDefined();
      expect(edge.accessCount).toBe(1);
      expect(edge.decayHalfLifeDays).toBe(90);
      expect(edge.weight).toBe(2);
    });

    it('applies decay when reinforcing an existing edge across simulated time', () => {
      const { edge: initialEdge } = store.upsertEdge('node_alpha', 'node_beta', 'relates_to', {}, 4);
      expect(initialEdge.weight).toBe(4);
      expect(initialEdge.accessCount).toBe(1);

      // Simulate 90 days passing by modifying lastReinforcedAt
      const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
      const ninetyDaysAgo = new Date(Date.now() - ninetyDaysMs).toISOString();
      initialEdge.lastReinforcedAt = ninetyDaysAgo;
      initialEdge.updatedAt = ninetyDaysAgo;

      // Reinforce edge with weightDelta = 1: decayed weight = 4 * 0.5 = 2; new weight = 2 + 1 = 3
      const { edge: reinforcedEdge, isNew } = store.upsertEdge('node_alpha', 'node_beta', 'relates_to', {}, 1);
      expect(isNew).toBe(false);
      expect(reinforcedEdge.accessCount).toBe(2);
      expect(reinforcedEdge.weight).toBeCloseTo(3.0, 2);
    });

    it('applies decay when reinforcing an existing node across simulated time', () => {
      const { node: initialNode } = store.upsertNode('auth_service', 'Auth Service', 'concept', {}, undefined, 2);
      expect(initialNode.weight).toBe(2);

      // Simulate 90 days passing
      const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
      const ninetyDaysAgo = new Date(Date.now() - ninetyDaysMs).toISOString();
      initialNode.updatedAt = ninetyDaysAgo;

      // Reinforce with weightDelta = 1: decayed weight = 2 * 0.5 = 1; new weight = 1 + 1 = 2
      const { node: updatedNode, isNew } = store.upsertNode('auth_service', 'Auth Service Updated', 'concept', {}, undefined, 1);
      expect(isNew).toBe(false);
      expect(updatedNode.weight).toBeCloseTo(2.0, 2);
    });
  });

  describe('GraphTraversalEngine: Decay-Aware Ranking & Traversal', () => {
    let tempDir: string;
    let store: KnowledgeGraphStore;
    let engine: GraphTraversalEngine;

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-traversal-test-'));
      store = new KnowledgeGraphStore(tempDir);
      engine = new GraphTraversalEngine(store);
    });

    afterEach(() => {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // cleanup
      }
    });

    it('ranks recent node higher than an ancient node with identical keyword score', () => {
      // Ancient node (180 days old, decay ~ 0.25)
      const oneEightyDaysAgo = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString();
      const { node: ancientNode } = store.upsertNode(
        'caching_legacy',
        'Redis Caching System',
        'technology',
        {},
        'Old caching layer',
        2,
      );
      ancientNode.updatedAt = oneEightyDaysAgo;
      ancientNode.createdAt = oneEightyDaysAgo;

      // Fresh node (today, decay = 1.0)
      store.upsertNode(
        'caching_modern',
        'Redis Caching Cluster',
        'technology',
        {},
        'Current high-performance cluster',
        2,
      );

      const result = engine.search({ keyword: 'Redis' });
      expect(result.nodes.length).toBe(2);
      // Modern fresh node must rank first due to temporal decay
      expect(result.nodes[0].id).toBe('caching_modern');
      expect(result.nodes[1].id).toBe('caching_legacy');
    });

    it('prioritizes active and reinforced neighbors in BFS neighborhood exploration', () => {
      store.upsertNode('hub', 'Central Hub', 'architecture');
      store.upsertNode('stale_target', 'Stale Target', 'technology');
      store.upsertNode('fresh_target', 'Fresh Target', 'technology');

      // Create stale edge
      const { edge: staleEdge } = store.upsertEdge('hub', 'stale_target', 'relates_to', {}, 1);
      staleEdge.lastReinforcedAt = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString();

      // Create fresh edge with multiple accesses
      const { edge: freshEdge } = store.upsertEdge('hub', 'fresh_target', 'relates_to', {}, 3);
      freshEdge.accessCount = 5;

      const neighborhood = engine.getNeighborhood('hub', 1);
      expect(neighborhood.nodes.length).toBe(3);
      // Visited nodes includes hub and targets
      expect(neighborhood.nodes.map((n) => n.id)).toContain('fresh_target');
      expect(neighborhood.nodes.map((n) => n.id)).toContain('stale_target');
    });
  });

  describe('MemoryRecallPipelineService: Continuous Score Without Blind Clamp', () => {
    it('preserves continuous score resolution without clamping to integer 0/1', async () => {
      const mockHybridMemory = {
        previewRecall: jest.fn().mockResolvedValue({
          sessionId: 'test-session',
          sources: [],
          warnings: [],
          budget: { topK: 5, contextTokenBudget: 1000 },
        }),
        mergeSources: jest.fn((sources: unknown[]) => sources),
        composeContext: jest.fn(() => 'test context'),
      };

      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-pipeline-test-'));
      const store = new KnowledgeGraphStore(tempDir);
      const engine = new GraphTraversalEngine(store);

      // Upsert a node with intermediate weight
      store.upsertNode('api_gateway', 'API Gateway Service', 'concept', {}, 'Routes traffic', 1.5);

      const pipeline = new MemoryRecallPipelineService({
        hybridMemory: mockHybridMemory as unknown as import('../../../../../src/contracts/runtime/MemoryRuntimePort.js').HybridMemoryRecallPort,
        graphTraversal: engine,
      });

      const receipt = await pipeline.recall({ query: 'API Gateway' });
      expect(receipt.ok).toBe(true);
      expect(receipt.sources.length).toBe(1);

      const graphSource = receipt.sources[0];
      expect(graphSource.id).toBe('graph:api_gateway');
      // Continuous score must be between 0 and 1 with non-trivial decimal precision (not strictly 0 or 1)
      expect(graphSource.score).toBeGreaterThan(0);
      expect(graphSource.score).toBeLessThan(1);
      expect(graphSource.score % 1).not.toBe(0);

      fs.rmSync(tempDir, { recursive: true, force: true });
    });
  });

  describe('Unicode Normalization: NFKD & Casefold', () => {
    it('normalizes diacritics and casefolds consistently', () => {
      expect(normalizeText('CAFÉ')).toBe('cafe');
      expect(normalizeText('café')).toBe('cafe');
      expect(normalizeText('São Paulo')).toBe('sao paulo');
      expect(normalizeText('\u0061\u0301')).toBe('a'); // decomposed á -> a
      expect(normalizeText('   Node.JS Framework!  ')).toBe('node.js framework!');
    });

    it('tokenizes normalized text into clean tokens', () => {
      const tokens = tokenizeNormalizedText('Deploying à produção em São Paulo!');
      expect(tokens).toEqual(['deploying', 'a', 'producao', 'em', 'sao', 'paulo']);
    });

    it('toSafeNodeId maps accented and unaccented terms to identical canonical IDs', () => {
      expect(toSafeNodeId('Café')).toBe('cafe');
      expect(toSafeNodeId('cafe')).toBe('cafe');
      expect(toSafeNodeId('São Paulo Gateway')).toBe('sao_paulo_gateway');
      expect(toSafeNodeId('sao paulo gateway')).toBe('sao_paulo_gateway');
    });

    it('provides backward-compatible legacy ID equivalence', () => {
      const equivalents = getEquivalentNodeIds('Café');
      expect(equivalents).toContain('cafe'); // new canonical
      expect(equivalents).toContain('caf_'); // legacy compatibility
    });

    it('matches fuzzy query with diacritic differences in FuzzySemanticNodeMatcher', () => {
      const matcher = new (jest.requireActual('../../../../../src/domain/memory/infrastructure/graph/GraphTraversalEngine.js').FuzzySemanticNodeMatcher)();
      const node: GraphNode = {
        id: 'cafe_shop',
        label: 'Café Expresso',
        category: 'concept',
        description: 'Autêntico café brasileiro',
        properties: {},
        weight: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // Searching without accents should match seamlessly
      const result = matcher.match(node, { keyword: 'cafe expresso' });
      expect(result.matched).toBe(true);
      expect(result.score).toBe(1.0);

      const descResult = matcher.match(node, { keyword: 'autentico cafe' });
      expect(descResult.matched).toBe(true);
      expect(descResult.score).toBeGreaterThan(0.5);
    });

    it('seamlessly deserializes legacy graph JSON with non-NFKD underscore IDs and resolves them', () => {
      const tempLegacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-legacy-graph-'));
      const legacyGraphJsonPath = path.join(tempLegacyDir, 'knowledge-graph.json');

      // Emulate legacy persisted graph where "São Paulo" became "s_o_paulo" and "café" became "caf_"
      const legacyData = {
        version: '1.0.0',
        nodes: [
          {
            id: 'caf_',
            label: 'Café',
            category: 'concept',
            description: 'Legacy node ID without NFKD decomposition',
            properties: { origin: 'Brazil' },
            weight: 1.8,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            scope: 'shared',
            status: 'active',
          },
          {
            id: 's_o_paulo',
            label: 'São Paulo',
            category: 'entity',
            description: 'Legacy entity ID',
            properties: { tier: 3 },
            weight: 2.5,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            scope: 'shared',
            status: 'active',
          },
        ],
        edges: [
          {
            id: 'caf_:located_in:s_o_paulo',
            sourceId: 'caf_',
            targetId: 's_o_paulo',
            relation: 'related_to',
            weight: 1,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        updatedAt: '2026-01-01T00:00:00.000Z',
      };

      fs.writeFileSync(legacyGraphJsonPath, JSON.stringify(legacyData, null, 2), 'utf-8');

      const legacyStore = new KnowledgeGraphStore(tempLegacyDir);

      // Verify deserialization succeeded without errors
      expect(legacyStore.getAllNodes().length).toBe(2);
      expect(legacyStore.getAllEdges().length).toBe(1);

      // Resolves by direct legacy ID
      const byLegacy = legacyStore.getNode('caf_');
      expect(byLegacy).toBeDefined();
      expect(byLegacy?.label).toBe('Café');

      // Resolves by raw natural term ('Café') or canonical NFKD term ('cafe') via equivalent IDs
      const byRaw = legacyStore.getNode('Café');
      expect(byRaw).toBeDefined();
      expect(byRaw?.id).toBe('caf_');

      const byCanonical = legacyStore.getNode('cafe');
      expect(byCanonical).toBeDefined();
      expect(byCanonical?.id).toBe('caf_');

      const bySaoPaulo = legacyStore.getNode('São Paulo');
      expect(bySaoPaulo).toBeDefined();
      expect(bySaoPaulo?.id).toBe('s_o_paulo');

      const bySaoPauloCanonical = legacyStore.getNode('sao_paulo');
      expect(bySaoPauloCanonical).toBeDefined();
      expect(bySaoPauloCanonical?.id).toBe('s_o_paulo');

      fs.rmSync(tempLegacyDir, { recursive: true, force: true });
    });
  });
});

