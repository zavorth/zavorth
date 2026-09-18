/**
 * Public contracts for Mnemos Dialectic Memory Debate & Causal Recall Lineage.
 * Phase 21 (F21.5 & F21.5b) — Adversarial candidate debate and explainable recall lineage.
 */

export type MemoryDialecticOutcome = 'adopt' | 'reject' | 'refine';

export type MemoryDialecticArgument = {
  readonly perspective: 'advocate' | 'skeptic' | 'arbiter';
  readonly argument: string;
  readonly confidence: number;
  readonly evidenceRefs?: readonly string[];
};

export type MemoryDialecticVerdict = {
  readonly candidateKey: string;
  readonly outcome: MemoryDialecticOutcome;
  readonly advocateArgument: string;
  readonly skepticArgument: string;
  readonly arbiterSynthesis: string;
  readonly finalConfidence: number;
  readonly recommendedRefinement?: string;
  readonly timestamp: string;
  readonly signature: string;
};

export type RecallCausalLineage = {
  readonly query: string;
  readonly memoryKey: string;
  readonly rank: number;
  readonly finalScore: number;
  readonly relevanceContribution: number;
  readonly recencyContribution: number;
  readonly frequencyContribution: number;
  readonly trustContribution: number;
  readonly diversityContribution: number;
  readonly consolidationContribution: number;
  readonly selectedReason: string;
  readonly timestamp: string;
};

export type RecallCausalTrace = {
  readonly traceId: string;
  readonly query: string;
  readonly totalCandidatesEvaluated: number;
  readonly recalledCount: number;
  readonly lineage: readonly RecallCausalLineage[];
  readonly timestamp: string;
};

export interface IMemoryDialecticDebater {
  conductCandidateDebate(candidate: {
    key: string;
    value: string;
    confidence: number;
    category?: string | null;
  }): Promise<MemoryDialecticVerdict>;
}
