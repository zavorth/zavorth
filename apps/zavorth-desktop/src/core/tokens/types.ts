export interface TokenBreakdown {
  readonly systemPromptTokens: number;
  readonly toolsTokens: number;
  readonly memoryTokens: number;
  readonly conversationTokens: number;
  readonly totalTokens: number;
  readonly contextLimitTokens: number;
}

export interface ContextUsageRatio {
  readonly percentUsed: number;
  readonly isWarning: boolean;
  readonly isCritical: boolean;
}
