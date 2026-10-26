import { describe, expect, it } from '@jest/globals';
import { PeerReviewAdvisoryService } from '../../src/domain/execution/infrastructure/agent/advisory/PeerReviewAdvisoryService.js';
import { MemoryRecallScorer } from '../../src/domain/memory/application/scoring/MemoryRecallScorer.js';
import { ZavorthMemoryPlaneService } from '../../src/domain/memory/application/ZavorthMemoryPlaneService.js';
import type { MemoryCandidate } from '../../src/contracts/memory/MemoryRecallScorerContract.js';

describe('Dialectic Candidate Debate & Causal Recall Lineage (F21.5 & F21.5b)', () => {
  const fixedClock = () => new Date('2026-09-18T10:00:00.000Z');

  describe('PeerReviewAdvisoryService Dialectic Debate', () => {
    it('adopts solid high-confidence candidate memory', async () => {
      const advisory = new PeerReviewAdvisoryService();
      const verdict = await advisory.conductCandidateDebate({
        key: 'project-architecture-solid',
        value: 'Strict English-first clean code standard with zero any type.',
        confidence: 0.95,
        category: 'architecture',
      });

      expect(verdict.outcome).toBe('adopt');
      expect(verdict.finalConfidence).toBe(0.95);
      expect(verdict.advocateArgument).toContain('useful observed knowledge');
      expect(verdict.signature).toHaveLength(64);
    });

    it('rejects candidate memory containing sensitive credentials', async () => {
      const advisory = new PeerReviewAdvisoryService();
      const verdict = await advisory.conductCandidateDebate({
        key: 'leaked-credential',
        value: 'api_token=ghp_1234567890abcdefghijklmnopqrstuvwxyz secret key',
        confidence: 0.9,
      });

      expect(verdict.outcome).toBe('reject');
      expect(verdict.finalConfidence).toBe(0.1);
      expect(verdict.skepticArgument).toContain('secrets or security-sensitive credentials');
    });

    it('recommends refine for vague or low-confidence candidate', async () => {
      const advisory = new PeerReviewAdvisoryService();
      const verdict = await advisory.conductCandidateDebate({
        key: 'vague-fact',
        value: 'short fact',
        confidence: 0.6,
      });

      expect(verdict.outcome).toBe('refine');
      expect(verdict.skepticArgument).toContain('vague');
    });

    it('leverages semantic evaluator for dialectic debate when present', async () => {
      const mockSemantic = {
        evaluateSecurityAndInvariants: async () => null,
        conductDialecticDebate: async () => ({
          topic: 'Candidate Memory Promotion',
          thesis: {
            personaId: 'advocate',
            name: 'Advocate',
            position: 'Pro-retention',
            arguments: ['LLM Thesis: High relevance to user productivity.'],
          },
          antithesis: {
            personaId: 'skeptic',
            name: 'Skeptic',
            position: 'Counter-adversary',
            counterArguments: ['LLM Antithesis: Might conflict with user preference.'],
          },
          synthesis: {
            consensusPoints: ['Valuable context', 'Actionable recommendation'],
            openRisks: [],
            actionableRecommendation: 'LLM Arbiter: Adopt with minor refinement.',
          },
        }),
      };

      const advisory = new PeerReviewAdvisoryService({ semanticEvaluator: mockSemantic });
      const verdict = await advisory.conductCandidateDebate({
        key: 'semantic-candidate',
        value: 'User prefers dark mode on desktop and light on mobile',
        confidence: 0.8,
      });

      expect(verdict.outcome).toBe('adopt');
      expect(verdict.advocateArgument).toContain('LLM Thesis');
      expect(verdict.arbiterSynthesis).toContain('LLM Arbiter');
    });
  });

  describe('Causal Recall Lineage in MemoryRecallScorer and MemoryPlane', () => {
    it('attaches causal lineage to scored candidates', async () => {
      const scorer = new MemoryRecallScorer({ clock: fixedClock });
      const candidates: MemoryCandidate[] = [
        {
          id: 'c-1',
          key: 'user-ts-preference',
          value: 'Prefers TypeScript strict mode with no implicit any',
          source: 'knowledge_graph',
          relevanceScore: 0.9,
          createdAt: '2026-09-18T09:00:00.000Z',
        },
      ];

      const scored = await scorer.scoreCandidatesAsync(candidates, 'typescript strict rules', 5);

      expect(scored.length).toBe(1);
      const item = scored[0];
      expect(item.lineage).toBeDefined();
      expect(item.lineage?.rank).toBe(1);
      expect(item.lineage?.relevanceContribution).toBeGreaterThan(0);
      expect(item.lineage?.selectedReason).toContain('Ranked #1');
      expect(item.lineage?.query).toBe('typescript strict rules');
    });

    it('captures causal trace in ZavorthMemoryPlaneService and snapshot', async () => {
      const memoryServiceMock = {
        listAll: async () => [],
        listRelevant: async () => [
          {
            id: 1,
            user_id: 'default',
            key: 'coding-standard',
            value: 'TypeScript clean-code guidelines',
            category: 'preference',
            created_at: '2026-09-18T09:00:00.000Z',
            updated_at: '2026-09-18T09:00:00.000Z',
          },
        ],
      };

      const plane = new ZavorthMemoryPlaneService({
        memoryService: memoryServiceMock,
        enableRecallScorer: true,
        now: fixedClock,
      });

      const recalled = await plane.queryRelevantMemories('default', 'TypeScript clean-code guidelines');
      expect(recalled.length).toBe(1);

      const trace = plane.getLastRecallCausalTrace();
      expect(trace).toBeDefined();
      expect(trace?.lineage.length).toBe(1);
      expect(trace?.lineage[0].memoryKey).toBe('coding-standard');

      const receipt = plane.getLastRecallReceipt();
      expect(receipt?.causalTrace).toBeDefined();
      expect(receipt?.causalTrace?.traceId).toBe(trace?.traceId);

      const snapshot = plane.buildSnapshotFast();
      expect(snapshot.lastRecallCausalTrace).toBeDefined();
      expect(snapshot.lastRecallCausalTrace?.traceId).toBe(trace?.traceId);
    });
  });
});
