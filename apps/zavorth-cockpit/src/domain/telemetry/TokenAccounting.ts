export interface TokenAccounting {
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly cachedTokens: number;
  readonly totalTokens: number;
  readonly estimatedSpendUsd: number;
  readonly tokensPerSecond: number;
}

export function createInitialTokenAccounting(): TokenAccounting {
  return {
    promptTokens: 0,
    completionTokens: 0,
    cachedTokens: 0,
    totalTokens: 0,
    estimatedSpendUsd: 0,
    tokensPerSecond: 0,
  };
}
