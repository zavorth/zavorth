import { MnemosDreamCycleService } from '../../../../../src/domain/memory/infrastructure/dreaming/MnemosDreamCycleService.js';
import type {
  MnemosDreamCycleInput,
  MnemosDreamObservation,
} from '../../../../../src/contracts/memory/MnemosDreamCycleContract.js';
import type { IMemoryDialecticDebater } from '../../../../../src/contracts/memory/MemoryCausalLineageContract.js';

function observation(overrides: Partial<MnemosDreamObservation> = {}): MnemosDreamObservation {
  return {
    id: overrides.id || 'obs-1',
    kind: overrides.kind || 'project-fact',
    text: overrides.text || 'Deploy window is Sunday morning for the production cluster migration window.',
    evidenceRefs: overrides.evidenceRefs || ['session-1'],
    updatedAt: overrides.updatedAt || '2026-01-01T00:00:00.000Z',
    confidence: overrides.confidence ?? 0.9,
  };
}

function input(overrides: Partial<MnemosDreamCycleInput> = {}): MnemosDreamCycleInput {
  return {
    storeId: 'dream-debate-test',
    sessions: [
      {
        sessionId: 'session-1',
        createdAt: '2026-01-01T00:00:00.000Z',
        summary: 's',
        observations: [],
      },
    ],
    existingMemories: [observation()],
    promotionThresholds: { minSignals: 1, minScore: 0.1 },
    ...overrides,
  };
}

function debater(outcome: 'adopt' | 'reject' | 'refine', finalConfidence = 0.5): IMemoryDialecticDebater {
  return {
    conductCandidateDebate: async (candidate) => ({
      candidateKey: candidate.key,
      outcome,
      advocateArgument: 'advocate',
      skepticArgument: `skeptic-${outcome}`,
      arbiterSynthesis: 'synthesis',
      finalConfidence,
      timestamp: '2026-01-01T00:00:00.000Z',
      signature: 'sig',
    }),
  };
}

describe('MnemosDreamCycleService.buildCycleWithDebate', () => {
  it('adopt keeps the candidate and records the verdict plus a dialectic-adopt action', async () => {
    const service = new MnemosDreamCycleService({
      now: () => new Date('2026-01-02T00:00:00.000Z'),
      dialecticDebater: debater('adopt'),
    });
    const snapshot = await service.buildCycleWithDebate(
      input({ enableDialecticDebate: true }),
    );
    expect(snapshot.candidateStore.memories).toHaveLength(1);
    expect(snapshot.candidateStore.memories[0]?.debateVerdict?.outcome).toBe('adopt');
    expect(snapshot.quarantine).toHaveLength(0);
    expect(snapshot.actions.some((a) => a.kind === 'dialectic-adopt')).toBe(true);
  });

  it('reject moves the candidate to quarantine with dialectic-rejected kind', async () => {
    const service = new MnemosDreamCycleService({
      now: () => new Date('2026-01-02T00:00:00.000Z'),
      dialecticDebater: debater('reject'),
    });
    const snapshot = await service.buildCycleWithDebate(
      input({ enableDialecticDebate: true }),
    );
    expect(snapshot.candidateStore.memories).toHaveLength(0);
    expect(snapshot.quarantine.some((q) => q.kind === 'dialectic-rejected')).toBe(true);
    expect(snapshot.status).toBe('needs-review');
    expect(snapshot.actions.some((a) => a.kind === 'dialectic-reject')).toBe(true);
  });

  it('refine keeps the candidate with the verdict confidence and a refine action', async () => {
    const service = new MnemosDreamCycleService({
      now: () => new Date('2026-01-02T00:00:00.000Z'),
      dialecticDebater: debater('refine', 0.4),
    });
    const snapshot = await service.buildCycleWithDebate(
      input({ enableDialecticDebate: true }),
    );
    expect(snapshot.candidateStore.memories).toHaveLength(1);
    expect(snapshot.candidateStore.memories[0]?.confidence).toBe(0.4);
    expect(snapshot.actions.some((a) => a.kind === 'dialectic-refine')).toBe(true);
  });

  it('flag off (or absent) returns the base snapshot untouched', async () => {
    const service = new MnemosDreamCycleService({
      now: () => new Date('2026-01-02T00:00:00.000Z'),
      dialecticDebater: debater('reject'),
    });
    const off = await service.buildCycleWithDebate(input({ enableDialecticDebate: false }));
    expect(off.candidateStore.memories).toHaveLength(1);
    expect(off.candidateStore.memories[0]?.debateVerdict).toBeUndefined();
    expect(off.actions.some((a) => a.kind.startsWith('dialectic-'))).toBe(false);
  });
});
