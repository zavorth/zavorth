export type TokenCompressionMode = 'aggressive' | 'standard' | 'default';

export interface TokenEconomyFilterOptions {
  readonly maxLines?: number;
  readonly condenseTests?: boolean;
  readonly condenseLockfiles?: boolean;
  readonly maxLineLength?: number;
  readonly compressionMode?: TokenCompressionMode;
  readonly compressCode?: boolean;
}

export interface TokenEconomyFilterResult {
  readonly text: string;
  readonly originalLength: number;
  readonly filteredLength: number;
  readonly estimatedTokensSaved: number;
  readonly savingsPercentage: number;
}

export interface TokenEconomyTurnCompactionOptions {
  readonly maxBudgetChars?: number;
  readonly maxBudgetTokens?: number;
  readonly preservedRecentTurns?: number;
  readonly largeOutputThresholdChars?: number;
}

export interface TokenEconomyCompactionResult {
  readonly compacted: boolean;
  readonly originalChars: number;
  readonly compactedChars: number;
  readonly estimatedTokensSaved: number;
  readonly savingsPercentage: number;
  readonly clearedToolOutputs: number;
  readonly compactedOlderMessages: number;
  readonly anchorPreserved: boolean;
}

export interface TokenEconomyCumulativeMetrics {
  readonly totalProcessedChars: number;
  readonly totalFilteredChars: number;
  readonly totalEstimatedTokensSaved: number;
  readonly totalToolOutputsFiltered: number;
  readonly totalTurnCompactions: number;
}
