import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { KnowledgeGraphStore } from '../../../../../src/domain/memory/infrastructure/graph/KnowledgeGraphStore.js';
import {
  MnemosDreamConsolidationService,
  type DreamConsolidationReceipt,
} from '../../../../../src/domain/memory/application/services/MnemosDreamConsolidationService.js';
import { MemoryRecallScorer } from '../../../../../src/domain/memory/application/scoring/MemoryRecallScorer.js';
import { ChatStreamSessionService } from '../../../../../src/domain/surface/application/services/ChatStreamSessionService.js';
import type { LlmFactExtractorEngine } from '../../../../../src/domain/memory/infrastructure/graph/MemoryGraphConsolidator.js';

describe('Mnemos Dream Cycle: Background Consolidation & Semantic Graph Synthesis (Etapa 3)', () => {
  let tmpDir: string;
  let store: KnowledgeGraphStore;
  let testClockTime: number;
  const mockClock = (): Date => new Date(testClockTime);

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mnemos-dream-test-'));
    store = new KnowledgeGraphStore(tmpDir);
    testClockTime = Date.parse('2026-10-10T12:00:00.000Z');
  });

  afterEach(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore tmp cleanup error
    }
  });

  describe('Idle Inactivity Trigger (Gatilho de Ociosidade)', () => {
    it('detects idle session when inactivity exceeds idleTimeoutMs and consolidates', async () => {
      const idleTimeoutMs = 60_000; // 1 minute
      const service = new MnemosDreamConsolidationService({
        store,
        idleTimeoutMs,
        clock: mockClock,
      });

      const sessionId = 'session_alpha';
      service.recordActivity(sessionId, {
        text: 'User prefers dark mode interfaces.\nZavorth runtime uses Pluggable Adapters.',
        turn: true,
      });

      const initialState = service.getSessionState(sessionId);
      expect(initialState?.status).toBe('active');
      expect(initialState?.unprocessedEvents).toBe(true);

      // Advance time by 30s (less than idleTimeout)
      testClockTime += 30_000;
      let receipts = await service.checkIdleAndConsolidate(testClockTime);
      expect(receipts.length).toBe(0);

      // Advance time past the 60s idle threshold (total 70s)
      testClockTime += 40_000;
      receipts = await service.checkIdleAndConsolidate(testClockTime);

      expect(receipts.length).toBe(1);
      const receipt = receipts[0]!;
      expect(receipt.sessionId).toBe(sessionId);
      expect(receipt.trigger).toBe('idle');
      expect(receipt.status).toBe('completed');
      expect(receipt.factsExtracted).toBeGreaterThanOrEqual(2);
      expect(receipt.temporalDecayApplied).toBe(true);

      // Graph store should now contain consolidated nodes and edges
      const nodes = store.getAllNodes();
      expect(nodes.some((n) => n.id === 'user' || n.label.toLowerCase() === 'user')).toBe(true);
      expect(nodes.some((n) => n.id === 'zavorth_runtime' || n.label.includes('Zavorth'))).toBe(true);

      // Session state should transition to consolidated
      const updatedState = service.getSessionState(sessionId);
      expect(updatedState?.status).toBe('consolidated');
      expect(updatedState?.unprocessedEvents).toBe(false);

      service.dispose();
    });

    it('manages background scheduler timer with safe unref capability', () => {
      const service = new MnemosDreamConsolidationService({
        store,
        sweepIntervalMs: 10_000,
        clock: mockClock,
      });

      expect(() => {
        service.startIdleMonitor(15_000);
        service.stopIdleMonitor();
      }).not.toThrow();

      service.dispose();
    });
  });

  describe('Session-End Trigger (Gatilho de Fim de Sessão)', () => {
    it('triggers immediate consolidation on session end with explicit transcript', async () => {
      const service = new MnemosDreamConsolidationService({
        store,
        clock: mockClock,
      });

      const sessionId = 'session_omega';
      const transcript = `
      PostgreSQL 16 supersedes MySQL 5.7
      Architecture precedes production deployment
      `;

      const receipt = await service.onSessionEnd(sessionId, { transcript });

      expect(receipt.sessionId).toBe(sessionId);
      expect(receipt.trigger).toBe('session_end');
      expect(receipt.status).toBe('completed');
      expect(receipt.nodesAdded).toBeGreaterThanOrEqual(2);
      expect(receipt.edgesAdded).toBeGreaterThanOrEqual(1);

      // Verify facts are in KnowledgeGraphStore
      const edges = store.getAllEdges();
      expect(edges.some((e) => e.relation === 'invalidates' || e.relation === 'precedes')).toBe(true);

      service.dispose();
    });

    it('returns skipped receipt when session has no actionable transcript', async () => {
      const service = new MnemosDreamConsolidationService({
        store,
        clock: mockClock,
      });

      const receipt = await service.onSessionEnd('empty_session', { transcript: '   ' });

      expect(receipt.status).toBe('skipped');
      expect(receipt.factsExtracted).toBe(0);

      service.dispose();
    });
  });

  describe('Semantic Fact Extraction with LLM Engine & Fallback', () => {
    it('uses LlmSemanticFactExtractor when llmEngine is supplied', async () => {
      const mockLlmEngine: LlmFactExtractorEngine = {
        completePrompt: async () => {
          return JSON.stringify([
            {
              subject: 'Vector DB',
              subjectCategory: 'technology',
              relation: 'uses',
              object: 'SqliteVec',
              objectCategory: 'technology',
              description: 'Local vector search backend',
              weight: 1.0,
            },
          ]);
        },
      };

      const service = new MnemosDreamConsolidationService({
        store,
        llmEngine: mockLlmEngine,
        clock: mockClock,
      });

      const sessionId = 'session_llm_extractor';
      const receipt = await service.onSessionEnd(sessionId, {
        transcript: 'We configured Vector DB with SqliteVec backend.',
      });

      expect(receipt.status).toBe('completed');
      expect(receipt.factsExtracted).toBe(1);

      const nodeA = store.getNode('vector_db');
      const nodeB = store.getNode('sqlitevec');
      expect(nodeA).toBeDefined();
      expect(nodeB).toBeDefined();

      const edge = store.getEdge('vector_db:uses:sqlitevec');
      expect(edge).toBeDefined();

      service.dispose();
    });

    it('falls back seamlessly to RuleBasedSemanticFactExtractor when LLM throws error', async () => {
      const failingLlmEngine: LlmFactExtractorEngine = {
        completePrompt: async () => {
          throw new Error('LLM rate limit or connection timeout');
        },
      };

      const service = new MnemosDreamConsolidationService({
        store,
        llmEngine: failingLlmEngine,
        clock: mockClock,
      });

      const receipt = await service.onSessionEnd('session_fallback', {
        transcript: 'Client runtime depends on Pluggable Adapters.',
      });

      expect(receipt.status).toBe('completed');
      expect(receipt.factsExtracted).toBe(1);
      expect(store.getNode('client_runtime')).toBeDefined();

      service.dispose();
    });
  });

  describe('MemoryRecallScorer: Weights Calibration & Temporal Decay', () => {
    it('applies temporal decay to node and edge weights over elapsed half-life', () => {
      const initialDate = '2026-07-12T12:00:00.000Z'; // 90 days before testClockTime
      const { node } = store.upsertNode('legacy_tech', 'Legacy Tech', 'technology', {}, undefined, 10, {
        validFrom: initialDate,
      });
      // Override createdAt and updatedAt to simulate an old fact
      node.createdAt = initialDate;
      node.updatedAt = initialDate;
      node.weight = 10;

      const { edge } = store.upsertEdge('legacy_tech', 'target_tech', 'uses', undefined, 10);
      edge.createdAt = initialDate;
      edge.updatedAt = initialDate;
      edge.lastReinforcedAt = initialDate;
      edge.weight = 10;

      const service = new MnemosDreamConsolidationService({
        store,
        halfLifeDays: 90,
        clock: mockClock,
      });

      // 90 days elapsed: temporal decay should be approx 0.5 (half-life)
      const expectedDecay = MemoryRecallScorer.calculateTemporalDecay(
        initialDate,
        90,
        testClockTime,
      );
      expect(expectedDecay).toBeCloseTo(0.5, 2);

      const decayReport = service.applyGraphTemporalDecay(testClockTime);
      expect(decayReport.nodesDecayed).toBeGreaterThanOrEqual(1);
      expect(decayReport.edgesDecayed).toBeGreaterThanOrEqual(1);

      const decayedNode = store.getNode('legacy_tech');
      expect(decayedNode?.weight).toBeCloseTo(5.0, 1);

      const decayedEdge = store.getEdge('legacy_tech:uses:target_tech');
      expect(decayedEdge?.weight).toBeCloseTo(5.0, 1);

      service.dispose();
    });

    it('scopes temporal decay to the actor partition when actorId is provided', () => {
      const initialDate = '2026-07-12T12:00:00.000Z'; // 90 days before testClockTime

      const seedNode = (
        id: string,
        metadata: { actorId?: string; scope?: 'private' | 'shared' | 'global' },
      ): void => {
        const { node } = store.upsertNode(id, `Node ${id}`, 'concept', {}, undefined, 10, {
          actorId: metadata.actorId,
          scope: metadata.scope,
          validFrom: initialDate,
        });
        // Override createdAt and updatedAt to simulate an old fact
        node.createdAt = initialDate;
        node.updatedAt = initialDate;
        node.weight = 10;
      };

      seedNode('resident_a_note', { actorId: 'resident-a', scope: 'private' });
      seedNode('resident_b_note', { actorId: 'resident-b', scope: 'private' });
      seedNode('resident_a_global_note', { actorId: 'resident-a', scope: 'global' });
      seedNode('unowned_note', {});

      const service = new MnemosDreamConsolidationService({
        store,
        halfLifeDays: 90,
        clock: mockClock,
      });

      // Resident A context: only the caller's partition decays
      const decayReport = service.applyGraphTemporalDecay(testClockTime, { actorId: 'resident-a' });
      expect(decayReport.nodesDecayed).toBe(3); // A's private + A's global + unowned
      expect(decayReport.edgesDecayed).toBe(0);

      expect(store.getNode('resident_a_note')?.weight).toBeCloseTo(5.0, 1);
      expect(store.getNode('resident_a_global_note')?.weight).toBeCloseTo(5.0, 1);
      expect(store.getNode('unowned_note')?.weight).toBeCloseTo(5.0, 1);
      // Resident B's node is outside the caller's partition: untouched
      expect(store.getNode('resident_b_note')?.weight).toBe(10);

      // Without actorId the behavior is unchanged: every node decays
      const globalDecayReport = service.applyGraphTemporalDecay(testClockTime);
      expect(globalDecayReport.nodesDecayed).toBe(4);

      service.dispose();
    });
  });

  describe('ChatStreamSessionService Stream Integration', () => {
    it('reconstructs session transcript from stream events and consolidates', async () => {
      const streamService = ChatStreamSessionService.getInstance();
      const service = new MnemosDreamConsolidationService({
        store,
        clock: mockClock,
      });

      const sessionId = 'stream_session_live';
      streamService.publishMessage(sessionId, {
        id: 'msg_1',
        role: 'user',
        text: 'User prefers strict typing in TypeScript.',
      });
      streamService.publishMessage(sessionId, {
        id: 'msg_2',
        role: 'assistant',
        text: 'Understood. Core system depends on SOLID architecture.',
      });

      const receipt = await service.onSessionEnd(sessionId);

      expect(receipt.status).toBe('completed');
      expect(receipt.factsExtracted).toBeGreaterThanOrEqual(2);

      const receiptsList = service.getReceipts();
      expect(receiptsList.length).toBeGreaterThanOrEqual(1);
      expect(receiptsList[0]?.sessionId).toBe(sessionId);

      streamService.clearSession(sessionId);
      service.dispose();
    });
  });
});
