import { MemoryRecallScorer } from '../../../../../src/domain/memory/application/scoring/MemoryRecallScorer.js';
import { MemoryTrustLedger } from '../../../../../src/domain/memory/infrastructure/persistence/MemoryTrustLedger.js';
import type { MemoryCandidate } from '../../../../../src/contracts/memory/MemoryRecallScorerContract.js';

describe('MemoryRecallScorer (Phase 19 - F19.1 & F19.4)', () => {
  const fixedNow = new Date('2026-09-18T10:00:00.000Z');

  it('detects trivial prompts and skips recall scoring', () => {
    const scorer = new MemoryRecallScorer({ clock: () => fixedNow });

    expect(scorer.isTrivialPrompt('hello')).toBe(true);
    expect(scorer.isTrivialPrompt('Good morning!')).toBe(true);
    expect(scorer.isTrivialPrompt('thanks')).toBe(true);
    expect(scorer.isTrivialPrompt('ok.')).toBe(true);
    expect(scorer.isTrivialPrompt('yes')).toBe(true);

    // Non-trivial queries
    expect(scorer.isTrivialPrompt('What was our decision on database sharding?')).toBe(false);
    expect(scorer.isTrivialPrompt('Find the API key rotation policy')).toBe(false);
  });

  it('scores candidates using the 6-dimension weighted composite formula', () => {
    const scorer = new MemoryRecallScorer({ clock: () => fixedNow });
    const candidates: MemoryCandidate[] = [
      {
        id: 'mem-1',
        key: 'db-engine',
        value: 'We use SQLite in WAL mode for all operational planes.',
        category: 'architecture',
        source: 'vector',
        relevanceScore: 0.9,
        createdAt: '2026-09-18T09:00:00.000Z',
      },
      {
        id: 'mem-2',
        key: 'ci-runner',
        value: 'GitHub Actions runs on ubuntu-latest.',
        category: 'devops',
        source: 'fts',
        relevanceScore: 0.4,
        createdAt: '2026-06-01T00:00:00.000Z',
      },
    ];

    const results = scorer.scoreCandidates(candidates, 'Which database engine do we use?');
    expect(results).toHaveLength(2);
    expect(results[0].candidate.id).toBe('mem-1');
    expect(results[0].compositeScore).toBeGreaterThan(results[1].compositeScore);
    expect(results[0].dimensionScores.relevance).toBe(0.9);
    expect(results[0].dimensionScores.trust).toBe(0.5); // Neutral default
  });

  it('applies temporal half-life decay to older memories', () => {
    const scorer = new MemoryRecallScorer({ clock: () => fixedNow });
    // 90 days before fixedNow (halfLifeDays = 90)
    const ninetyDaysAgo = new Date(fixedNow.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();

    const candidates: MemoryCandidate[] = [
      {
        id: 'mem-fresh',
        key: 'rule-a',
        value: 'Active policy',
        source: 'vector',
        relevanceScore: 0.8,
        createdAt: fixedNow.toISOString(),
      },
      {
        id: 'mem-aged',
        key: 'rule-b',
        value: 'Active policy',
        source: 'vector',
        relevanceScore: 0.8,
        createdAt: ninetyDaysAgo,
      },
    ];

    const results = scorer.scoreCandidates(candidates, 'policy');
    const fresh = results.find((r) => r.candidate.id === 'mem-fresh');
    const aged = results.find((r) => r.candidate.id === 'mem-aged');

    expect(fresh?.temporalDecayMultiplier).toBeCloseTo(1.0, 2);
    expect(aged?.temporalDecayMultiplier).toBeCloseTo(0.5, 2);
    expect(fresh!.compositeScore).toBeGreaterThan(aged!.compositeScore);
  });

  it('protects context window by spilling oversized memories', () => {
    const scorer = new MemoryRecallScorer({
      clock: () => fixedNow,
      weights: { maxCharsPerEntry: 50 },
    });

    const hugeText = 'A'.repeat(200);
    const candidates: MemoryCandidate[] = [
      {
        id: 'mem-huge',
        key: 'huge-fact',
        value: hugeText,
        source: 'vector',
        relevanceScore: 0.8,
      },
    ];

    const results = scorer.scoreCandidates(candidates, 'query');
    expect(results[0].spilled).toBe(true);
    expect(results[0].candidate.value).toHaveLength(50 + '... [SPILL]'.length);
    expect(results[0].candidate.value).toContain('... [SPILL]');
  });

  it('flags contradictions on superseded knowledge graph entities', () => {
    const scorer = new MemoryRecallScorer({ clock: () => fixedNow });
    const candidates: MemoryCandidate[] = [
      {
        id: 'kg-entity-1',
        key: 'kg:user_role',
        value: '[ROLE] Operator (superseded)',
        source: 'knowledge_graph',
        relevanceScore: 0.8,
        contradicted: true,
      },
    ];

    const results = scorer.scoreCandidates(candidates, 'role');
    expect(results[0].contradictionFlagged).toBe(true);
  });

  it('creates verifiable sha256 audit receipts', () => {
    const scorer = new MemoryRecallScorer({ clock: () => fixedNow });
    const receipt = scorer.createAuditReceipt('list servers', false, 10, 3);

    expect(receipt.receiptId).toMatch(/^receipt_recall_[0-9a-f]{16}$/);
    expect(receipt.query).toBe('list servers');
    expect(receipt.totalCandidates).toBe(10);
    expect(receipt.selectedCount).toBe(3);
    expect(receipt.signature).toHaveLength(64);
  });

  it('integrates with MemoryTrustLedger for real-usage learning', async () => {
    const ledger = new MemoryTrustLedger({ clock: () => fixedNow });
    // Record grounding to elevate trust
    await ledger.recordGrounded('trusted-fact');
    await ledger.recordGrounded('trusted-fact');

    const scorer = new MemoryRecallScorer({
      clock: () => fixedNow,
      trustLedger: ledger,
    });

    const candidates: MemoryCandidate[] = [
      {
        id: 'mem-elevated',
        key: 'trusted-fact',
        value: 'Grounded truth',
        source: 'vector',
        relevanceScore: 0.7,
      },
      {
        id: 'mem-neutral',
        key: 'untested-fact',
        value: 'Untested fact',
        source: 'vector',
        relevanceScore: 0.7,
      },
    ];

    const results = await scorer.scoreCandidatesAsync(candidates, 'verify truth');
    const elevated = results.find((r) => r.candidate.key === 'trusted-fact');
    const neutral = results.find((r) => r.candidate.key === 'untested-fact');

    expect(elevated?.dimensionScores.trust).toBe(0.6); // 0.5 + 0.05*2
    expect(neutral?.dimensionScores.trust).toBe(0.5);
    expect(elevated!.compositeScore).toBeGreaterThan(neutral!.compositeScore);
  });
});
