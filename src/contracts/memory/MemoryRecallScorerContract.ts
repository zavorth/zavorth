/**
 * Public contracts for the unified Mnemos Memory Recall Scorer.
 * Live recall scoring, temporal decay, and trivial filtering.
 */

export type MemoryCandidateSource =
  | 'vector'
  | 'fts'
  | 'knowledge_graph'
  | 'recent'
  | 'historical';

export type MemoryRecallWeights = {
  readonly relevance: number;
  readonly trust: number;
  readonly recency: number;
  readonly frequency: number;
  readonly diversity: number;
  readonly consolidation: number;
  readonly halfLifeDays: number;
  readonly minTrustThreshold: number;
  readonly maxCharsPerEntry: number;
};

export type MemoryCandidate = {
  readonly id: string | number;
  readonly key: string;
  readonly value: string;
  readonly category?: string | null;
  readonly source: MemoryCandidateSource;
  readonly relevanceScore: number;
  readonly createdAt?: string | null;
  readonly updatedAt?: string | null;
  readonly entityId?: string | null;
  readonly contradicted?: boolean;
  /**
   * Scope the candidate belongs to. Carried so a recall keeps the belonging of
   * the memory it surfaced; a candidate with no scope (a knowledge-graph
   * entity) inherits the scope of the read that surfaced it.
   */
  readonly scopeId?: string | null;
};

import type { RecallCausalLineage, RecallCausalTrace } from './MemoryCausalLineageContract.js';

export type DimensionScores = {
  readonly relevance: number;
  readonly trust: number;
  readonly recency: number;
  readonly frequency: number;
  readonly diversity: number;
  readonly consolidation: number;
};

export type ScoredMemoryResult = {
  readonly candidate: MemoryCandidate;
  readonly compositeScore: number;
  readonly dimensionScores: DimensionScores;
  readonly temporalDecayMultiplier: number;
  readonly spilled: boolean;
  readonly contradictionFlagged: boolean;
  readonly lineage?: RecallCausalLineage;
};

export type RecallAuditReceipt = {
  readonly receiptId: string;
  readonly query: string;
  readonly skippedTrivial: boolean;
  readonly totalCandidates: number;
  readonly selectedCount: number;
  readonly timestamp: string;
  readonly signature: string;
  readonly causalTrace?: RecallCausalTrace;
};

export interface IMemoryRecallScorer {
  scoreCandidates(
    candidates: readonly MemoryCandidate[],
    query: string,
    topK?: number,
  ): ScoredMemoryResult[];

  scoreCandidatesAsync(
    candidates: readonly MemoryCandidate[],
    query: string,
    topK?: number,
  ): Promise<ScoredMemoryResult[]>;

  isTrivialPrompt(prompt: string): boolean;

  createAuditReceipt(
    query: string,
    skippedTrivial: boolean,
    totalCandidates: number,
    selectedCount: number,
    causalTrace?: RecallCausalTrace,
  ): RecallAuditReceipt;
}
