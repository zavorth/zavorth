export interface TokenUsage {
  readonly input: number;
  readonly output: number;
}

export interface TokenUnitPrices {
  readonly inputPerMillionUsd?: number;
  readonly outputPerMillionUsd?: number;
}

export function estimateUsageCostUsd(
  usage: TokenUsage | undefined,
  prices: TokenUnitPrices | undefined,
): number | null {
  if (!usage || !prices) {
    return null;
  }
  const { inputPerMillionUsd, outputPerMillionUsd } = prices;
  if (inputPerMillionUsd === undefined && outputPerMillionUsd === undefined) {
    return null;
  }
  const inputCost = inputPerMillionUsd !== undefined ? (usage.input / 1_000_000) * inputPerMillionUsd : 0;
  const outputCost =
    outputPerMillionUsd !== undefined ? (usage.output / 1_000_000) * outputPerMillionUsd : 0;
  return Math.round((inputCost + outputCost) * 1_000_000) / 1_000_000;
}
