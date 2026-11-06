import { STRATEGY_WEIGHTS, scoreCandidates } from '../../../src/domain/providers/infrastructure/selection/ScoringPolicy.js';
import { type CandidateModel } from '../../../src/domain/providers/infrastructure/selection/types.js';

function candidate(overrides: Partial<CandidateModel> & Pick<CandidateModel, 'providerId' | 'modelId'>): CandidateModel {
  return {
    costInput: null,
    costOutput: null,
    freshnessDays: null,
    historyRate: null,
    tombstoned: false,
    capabilities: { attachment: false, reasoning: false, toolCall: false, tags: [] },
    apiKeyEnvs: [],
    ...overrides,
  };
}

describe('ScoringPolicy', () => {
  it('weights sum to 1 for every strategy', () => {
    for (const weights of Object.values(STRATEGY_WEIGHTS)) {
      expect(weights.cost + weights.freshness + weights.history).toBeCloseTo(1, 10);
    }
  });

  it('cheapest strategy prefers lower input cost', () => {
    const ranked = scoreCandidates(
      [
        candidate({ providerId: 'a', modelId: 'expensive', costInput: 10 }),
        candidate({ providerId: 'b', modelId: 'cheap', costInput: 1 }),
      ],
      'cheapest',
    );
    expect(ranked[0]?.modelId).toBe('cheap');
  });

  it('freshest strategy prefers lower freshnessDays', () => {
    const ranked = scoreCandidates(
      [
        candidate({ providerId: 'a', modelId: 'stale', freshnessDays: 400, costInput: 1 }),
        candidate({ providerId: 'b', modelId: 'new', freshnessDays: 2, costInput: 5 }),
      ],
      'freshest',
    );
    expect(ranked[0]?.modelId).toBe('new');
  });

  it('history rate lifts a candidate under balanced scoring', () => {
    const ranked = scoreCandidates(
      [
        candidate({ providerId: 'a', modelId: 'flaky', costInput: 1, historyRate: 0.1 }),
        candidate({ providerId: 'b', modelId: 'reliable', costInput: 1, historyRate: 0.95 }),
      ],
      'balanced',
    );
    expect(ranked[0]?.modelId).toBe('reliable');
  });

  it('tie-breaks deterministically by cost, provider, then model id', () => {
    const inputs = [
      candidate({ providerId: 'z', modelId: 'm', costInput: 1 }),
      candidate({ providerId: 'a', modelId: 'm', costInput: 1 }),
      candidate({ providerId: 'a', modelId: 'a', costInput: 1 }),
      candidate({ providerId: 'a', modelId: 'cheap', costInput: 0.5 }),
    ];
    const ranked = scoreCandidates(inputs, 'balanced');
    expect(ranked.map((c) => `${c.providerId}/${c.modelId}`)).toEqual([
      'a/cheap',
      'a/a',
      'a/m',
      'z/m',
    ]);
    const reshuffled = scoreCandidates([...inputs].reverse(), 'balanced');
    expect(reshuffled.map((c) => `${c.providerId}/${c.modelId}`)).toEqual(
      ranked.map((c) => `${c.providerId}/${c.modelId}`),
    );
  });

  it('treats unknown cost, freshness, and history as neutral', () => {
    const ranked = scoreCandidates(
      [
        candidate({ providerId: 'a', modelId: 'unknown', costInput: null, freshnessDays: null, historyRate: null }),
        candidate({ providerId: 'b', modelId: 'mid', costInput: 5, freshnessDays: 10, historyRate: 0.5 }),
      ],
      'balanced',
    );
    expect(ranked).toHaveLength(2);
    expect(ranked.every((c) => Number.isFinite(c.score))).toBe(true);
  });

  it('ranks a single candidate with only cost known at cost-weighted score', () => {
    const ranked = scoreCandidates([candidate({ providerId: 'solo', modelId: 'only', costInput: 99 })], 'cheapest');
    expect(ranked[0]?.score).toBeCloseTo(0.85, 10);
  });
});
