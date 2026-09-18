/**
 * Public contracts for the Mnemos Memory Economy and Knapsack Governor.
 * Phase 21 (F21.4) — Utility density budgeting and graceful first-class archiving.
 */

export type MemoryEconomyItem = {
  readonly key: string;
  readonly value: string;
  readonly category?: string | null;
  readonly trustScore: number;
  readonly relevanceScore: number;
  readonly lastRecalledAt?: string | null;
  readonly tokenCost?: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
};

export type MemoryEconomyBudget = {
  readonly maxTotalTokens: number;
  readonly maxEntries: number;
  readonly minDensityThreshold?: number;
};

export type MemoryEconomyDecision = 'retain' | 'archive';

export type MemoryEconomyEvaluation = {
  readonly item: MemoryEconomyItem;
  readonly tokenCost: number;
  readonly recencyFactor: number;
  readonly utilityScore: number;
  readonly utilityDensity: number;
  readonly decision: MemoryEconomyDecision;
  readonly reason: string;
};

export type MemoryEconomyArchiveReceipt = {
  readonly receiptId: string;
  readonly operation: 'memory.forget.economic';
  readonly archivedKeys: readonly string[];
  readonly retainedKeys: readonly string[];
  readonly totalTokensBefore: number;
  readonly totalTokensAfter: number;
  readonly tokensReclaimed: number;
  readonly timestamp: string;
  readonly signature: string;
};

export type MemoryEconomyAuditResult = {
  readonly budget: MemoryEconomyBudget;
  readonly totalItemsEvaluated: number;
  readonly retainedCount: number;
  readonly archivedCount: number;
  readonly retainedItems: readonly MemoryEconomyItem[];
  readonly archivedItems: readonly MemoryEconomyItem[];
  readonly evaluations: readonly MemoryEconomyEvaluation[];
  readonly receipt: MemoryEconomyArchiveReceipt;
};

export type MemoryEconomyOptions = {
  readonly defaultBudget?: Partial<MemoryEconomyBudget>;
  readonly clock?: () => Date;
  readonly halfLifeDays?: number;
};

export interface IMemoryEconomyGovernor {
  evaluateEconomy(
    items: readonly MemoryEconomyItem[],
    budget?: Partial<MemoryEconomyBudget>,
  ): MemoryEconomyAuditResult;

  archiveLowDensity(
    items: readonly MemoryEconomyItem[],
    budget?: Partial<MemoryEconomyBudget>,
  ): Promise<MemoryEconomyAuditResult>;
}
