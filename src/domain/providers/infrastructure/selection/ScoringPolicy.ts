import type { CandidateModel, ScoredCandidate, SelectionStrategy } from './types.js';

export interface ScoringWeights {
  readonly cost: number;
  readonly freshness: number;
  readonly history: number;
}

export const STRATEGY_WEIGHTS: Readonly<Record<SelectionStrategy, ScoringWeights>> = {
  cheapest: { cost: 0.7, freshness: 0.1, history: 0.2 },
  balanced: { cost: 0.4, freshness: 0.3, history: 0.3 },
  freshest: { cost: 0.2, freshness: 0.6, history: 0.2 },
};

const NEUTRAL = 0.5;

function normalizeLowerIsBetter(values: ReadonlyArray<number | null>): number[] {
  const known = values.filter((v): v is number => v !== null);
  if (known.length === 0) {
    return values.map(() => NEUTRAL);
  }
  const min = Math.min(...known);
  const max = Math.max(...known);
  if (min === max) {
    return values.map((v) => (v === null ? NEUTRAL : 1));
  }
  return values.map((v) => {
    if (v === null) return NEUTRAL;
    return (max - v) / (max - min);
  });
}

function normalizeHigherIsBetter(values: ReadonlyArray<number | null>): number[] {
  const known = values.filter((v): v is number => v !== null);
  if (known.length === 0) {
    return values.map(() => NEUTRAL);
  }
  const min = Math.min(...known);
  const max = Math.max(...known);
  if (min === max) {
    return values.map((v) => (v === null ? NEUTRAL : 1));
  }
  return values.map((v) => {
    if (v === null) return NEUTRAL;
    return (v - min) / (max - min);
  });
}

function compareForTieBreak(a: CandidateModel, b: CandidateModel): number {
  const aCost = a.costInput ?? Number.POSITIVE_INFINITY;
  const bCost = b.costInput ?? Number.POSITIVE_INFINITY;
  if (aCost !== bCost) return aCost - bCost;
  if (a.providerId !== b.providerId) return a.providerId < b.providerId ? -1 : 1;
  if (a.modelId !== b.modelId) return a.modelId < b.modelId ? -1 : 1;
  return 0;
}

export function scoreCandidates(
  candidates: readonly CandidateModel[],
  strategy: SelectionStrategy,
  overrides?: Partial<ScoringWeights>,
): ScoredCandidate[] {
  const weights: ScoringWeights = { ...STRATEGY_WEIGHTS[strategy], ...overrides };
  const costScores = normalizeLowerIsBetter(candidates.map((c) => c.costInput));
  const freshnessScores = normalizeLowerIsBetter(candidates.map((c) => c.freshnessDays));
  const historyScores = normalizeHigherIsBetter(candidates.map((c) => c.historyRate));

  const scored = candidates.map((candidate, index) => ({
    ...candidate,
    score:
      weights.cost * costScores[index]! +
      weights.freshness * freshnessScores[index]! +
      weights.history * historyScores[index]!,
  }));

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return compareForTieBreak(a, b);
  });

  return scored;
}
