import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { KnowledgeGraphStore } from '../../../../../src/domain/memory/infrastructure/graph/KnowledgeGraphStore.js';
import { GraphTraversalEngine } from '../../../../../src/domain/memory/infrastructure/graph/GraphTraversalEngine.js';
import type {
  GraphNodeCategory,
  GraphRelationType,
} from '../../../../../src/domain/memory/infrastructure/graph/types.js';
import {
  recordKnowledgeInvalidation,
  queryKnowledgeFacts,
} from '../../../../../src/domain/memory/learned-knowledge/KnowledgeFactsRecall.js';
import {
  MemoryGraphConsolidator,
  SemanticRelationRuleRegistry,
  RuleBasedSemanticFactExtractor,
  LlmSemanticFactExtractor,
} from '../../../../../src/domain/memory/infrastructure/graph/MemoryGraphConsolidator.js';
import { AboutYouService } from '../../../../../src/domain/memory/learned-knowledge/AboutYouService.js';


describe('Causal Knowledge Graph Memory Integration (Phase 3)', () => {
  let tmpDir: string;
  let store: KnowledgeGraphStore;
  let engine: GraphTraversalEngine;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-causal-graph-test-'));
    store = new KnowledgeGraphStore(tmpDir);
    engine = new GraphTraversalEngine(store);
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore tmp cleanup error
    }
  });

  describe('Causal Node Categories & Relation Types', () => {
    it('supports premise, decision, and constraint node categories', () => {
      const categories: GraphNodeCategory[] = ['premise', 'decision', 'constraint'];
      for (const cat of categories) {
        const { node } = store.upsertNode(`node-${cat}`, `Sample ${cat}`, cat, { active: true });
        expect(node.category).toBe(cat);
      }
    });

    it('supports invalidates, precedes, and derived_from relation types', () => {
      const relations: GraphRelationType[] = ['invalidates', 'precedes', 'derived_from'];
      store.upsertNode('n1', 'Node 1', 'premise');
      store.upsertNode('n2', 'Node 2', 'decision');

      for (const rel of relations) {
        const { edge } = store.upsertEdge('n1', 'n2', rel);
        expect(edge.relation).toBe(rel);
      }
    });
  });

  describe('GraphTraversalEngine Causal Invalidation', () => {
    it('detects when a node is invalidated by an invalidates edge', () => {
      store.upsertNode('fact-old', 'MySQL 5.7 Database', 'decision');
      store.upsertNode('fact-new', 'PostgreSQL 16 Migration', 'decision');

      expect(engine.isNodeInvalidated('fact-old')).toBe(false);

      const edge = engine.recordInvalidation('fact-new', 'fact-old', 'Migrated away from MySQL');
      expect(edge.relation).toBe('invalidates');
      expect(edge.sourceId).toBe('fact-new');
      expect(edge.targetId).toBe('fact-old');

      expect(engine.isNodeInvalidated('fact-old')).toBe(true);
      expect(engine.isNodeInvalidated('fact-new')).toBe(false);

      const invalidators = engine.getInvalidatingPredecessors('fact-old');
      expect(invalidators.length).toBe(1);
      expect(invalidators[0].id).toBe('fact-new');
    });

    it('filters active nodes excluding invalidated nodes', () => {
      const n1 = store.upsertNode('rule-v1', 'Legacy Auth', 'rule').node;
      const n2 = store.upsertNode('rule-v2', 'OAuth2 + PKCE', 'rule').node;
      const n3 = store.upsertNode('rule-v3', 'Rate Limiting', 'constraint').node;

      engine.recordInvalidation('rule-v2', 'rule-v1', 'Superseded by OAuth2 standard');

      const active = engine.filterActiveNodes([n1, n2, n3]);
      expect(active.map((n) => n.id)).toEqual(['rule-v2', 'rule-v3']);
    });

    it('recovers causal chain leading to a decision', () => {
      const p1 = store.upsertNode('premise-traffic', 'Traffic exceeded 10k rps', 'premise').node;
      const d1 = store.upsertNode('decision-sharding', 'Implement Database Sharding', 'decision').node;
      const c1 = store.upsertNode('constraint-latency', 'P99 must remain under 50ms', 'constraint').node;

      store.upsertEdge(p1.id, d1.id, 'derived_from');
      store.upsertEdge(c1.id, d1.id, 'precedes');

      const chain = engine.findCausalChain(d1.id);
      expect(chain.premises.map((n) => n.id)).toContain('premise-traffic');
      expect(chain.constraints.map((n) => n.id)).toContain('constraint-latency');
      expect(chain.decisions.map((n) => n.id)).toContain('decision-sharding');
    });

    it('searches graph nodes with fuzzy/token-overlap relevance scoring and custom matchers', () => {
      store.upsertNode('node-db-mig', 'Database Migration to Postgres', 'decision', {}, 'Applied schema migration');
      store.upsertNode('node-auth', 'OAuth2 PKCE Flow', 'decision');

      // 1. Token overlap search (words in different order)
      const tokenRes = engine.search({ keyword: 'postgres migration' });
      expect(tokenRes.nodes.some((n) => n.id === 'node-db-mig')).toBe(true);
      expect(tokenRes.nodes.some((n) => n.id === 'node-auth')).toBe(false);

      // 2. Custom matcher
      const customRes = engine.search({
        matcher: (node) => ({
          matched: node.category === 'decision' && node.label.includes('PKCE'),
          score: 1.0,
        }),
      });
      expect(customRes.nodes.length).toBe(1);
      expect(customRes.nodes[0].id).toBe('node-auth');
    });
  });

  describe('KnowledgeFactsRecall with Causal Invalidation', () => {
    it('records knowledge invalidation with audit receipt', () => {
      const receipt = recordKnowledgeInvalidation({
        sourceId: 'doc-v2',
        targetId: 'doc-v1',
        reason: 'API v1 is deprecated and retired',
        projectRoot: tmpDir,
      });

      expect(receipt.version).toBe('2026-05-12.knowledge-invalidation-receipt-v1');
      expect(receipt.relation).toBe('invalidates');
      expect(receipt.sourceId).toBe('doc-v2');
      expect(receipt.targetId).toBe('doc-v1');
      expect(receipt.reason).toBe('API v1 is deprecated and retired');
      expect(receipt.tombstoneCreated).toBe(true);

      const loadedStore = new KnowledgeGraphStore(path.join(tmpDir, '.zavorth', 'memory'));
      const loadedEngine = new GraphTraversalEngine(loadedStore);
      expect(loadedEngine.isNodeInvalidated('doc-v1')).toBe(true);
    });

    it('filters out invalidated facts from recall queries', () => {
      const wikiDir = path.join(tmpDir, '.zavorth', 'wiki');
      fs.mkdirSync(wikiDir, { recursive: true });

      fs.writeFileSync(
        path.join(wikiDir, 'deprecated.md'),
        '# Deprecated Architecture\nOld architecture details.',
        'utf8',
      );
      fs.writeFileSync(
        path.join(wikiDir, 'active.md'),
        '# Modern Architecture\nNew active architecture details.',
        'utf8',
      );

      const index = {
        pages: [
          {
            id: 'page-deprecated',
            path: '.zavorth/wiki/deprecated.md',
            title: 'Deprecated Architecture',
            tags: ['architecture'],
          },
          {
            id: 'page-modern',
            path: '.zavorth/wiki/active.md',
            title: 'Modern Architecture',
            tags: ['architecture'],
          },
        ],
        edges: [],
      };
      fs.writeFileSync(path.join(wikiDir, 'index.json'), JSON.stringify(index, null, 2), 'utf8');

      // Record invalidation in the graph for page-deprecated
      recordKnowledgeInvalidation({
        sourceId: 'page-modern',
        targetId: 'page-deprecated',
        reason: 'Replaced architecture',
        projectRoot: tmpDir,
      });

      // Querying with filterInvalidated: true should omit page-deprecated
      const res = queryKnowledgeFacts({
        query: 'architecture',
        projectRoot: tmpDir,
        filterInvalidated: true,
      });

      expect(res.pillar).toBe('knowledge');
      expect(res.hits.length).toBe(1);
      expect(res.hits[0].pageId).toBe('page-modern');
      expect(res.hits.some((h) => h.pageId === 'page-deprecated')).toBe(false);
    });
  });

  describe('MemoryGraphConsolidator Causal Edge Synthesis', () => {
    it('synthesizes causal edge directly into graph store', () => {
      const consolidator = new MemoryGraphConsolidator(store);
      const res = consolidator.synthesizeCausalEdge({
        sourceId: 'decision-new-engine',
        targetId: 'decision-legacy-engine',
        relation: 'invalidates',
        sourceLabel: 'Modern Engine',
        targetLabel: 'Legacy Engine',
        reason: 'Superseded by v2 architecture',
      });

      expect(res.nodeAId).toBe('decision-new-engine');
      expect(res.nodeBId).toBe('decision-legacy-engine');
      expect(engine.isNodeInvalidated('decision-legacy-engine')).toBe(true);
      expect(engine.isNodeInvalidated('decision-new-engine')).toBe(false);
    });

    it('extracts causal invalidation and precedes from session text', async () => {
      const consolidator = new MemoryGraphConsolidator(store);
      const text = [
        'ZavorthV2 supersedes ZavorthV1',
        'SchemaMigration precedes Deployment',
        'QuantumEngine derived from ZavorthCore',
      ].join('\n');

      const result = await consolidator.extractAndConsolidateSemantic(text);
      expect(result.factsProcessed).toBe(3);

      expect(engine.isNodeInvalidated('zavorthv1')).toBe(true);
      expect(engine.isNodeInvalidated('zavorthv2')).toBe(false);

      const chain = engine.findCausalChain('deployment');
      expect(chain.decisions.some((d) => d.id === 'schemamigration')).toBe(true);
    });

    it('supports registering localized custom rules dynamically', async () => {
      const registry = new SemanticRelationRuleRegistry([]);
      registry.registerRule({
        relation: 'invalidates',
        triggers: ['replaces completely'],
        subjectCategory: 'decision',
        objectCategory: 'decision',
      });
      const consolidator = new MemoryGraphConsolidator(store, { ruleRegistry: registry });
      const text = 'ZavorthV2 replaces completely ZavorthV1';

      const result = await consolidator.extractAndConsolidateSemantic(text);
      expect(result.factsProcessed).toBe(1);

      expect(engine.isNodeInvalidated('zavorthv1')).toBe(true);
      expect(engine.isNodeInvalidated('zavorthv2')).toBe(false);
    });

    it('extracts semantic relations from any natural language using LLM engine', async () => {
      const mockLlmEngine = {
        completePrompt: jest.fn().mockResolvedValue(
          JSON.stringify([
            {
              subject: 'ZavorthV2',
              subjectCategory: 'decision',
              relation: 'invalidates',
              object: 'ZavorthV1',
              objectCategory: 'decision',
            },
            {
              subject: 'DatabaseMigration',
              subjectCategory: 'decision',
              relation: 'precedes',
              object: 'ProductionRelease',
              objectCategory: 'architecture',
            },
          ]),
        ),
      };

      const consolidator = new MemoryGraphConsolidator(store, { llmEngine: mockLlmEngine });
      const semanticRes = await consolidator.extractAndConsolidateSemantic(
        'The modern engine supersedes the legacy engine completely prior to release.',
      );
      expect(semanticRes.factsProcessed).toBe(2);
      expect(engine.isNodeInvalidated('zavorthv1')).toBe(true);
      expect(mockLlmEngine.completePrompt).toHaveBeenCalledTimes(1);
    });
  });

  describe('AboutYouService Causal Invalidation Integration', () => {
    it('records invalidation when fact is forgotten and filters from snapshot', () => {
      const aboutYou = new AboutYouService({ projectRoot: tmpDir });

      // Propose and approve a fact
      const prop = aboutYou.propose('user-test', {
        key: 'preferred_editor',
        value: 'vim',
      });
      expect(prop.ok).toBe(true);
      aboutYou.approve('user-test', prop.draft!.id);

      const snapBefore = aboutYou.buildSnapshot('user-test');
      expect(snapBefore.facts.some((f) => f.key === 'preferred_editor')).toBe(true);

      // Forget the fact
      const forgetRes = aboutYou.forget('user-test', 'preferred_editor');
      expect(forgetRes.ok).toBe(true);

      // Invalidation tombstone should be in graph
      const graphStore = new KnowledgeGraphStore(path.join(tmpDir, '.zavorth', 'memory'));
      const traversal = new GraphTraversalEngine(graphStore);
      expect(traversal.isNodeInvalidated('preferred_editor')).toBe(true);

      // Snapshot should now filter out the invalidated fact
      const snapAfter = aboutYou.buildSnapshot('user-test');
      expect(snapAfter.facts.some((f) => f.key === 'preferred_editor')).toBe(false);
    });
  });
});

