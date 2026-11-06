export class TokenAccounting {
  public constructor(
    public readonly promptTokens: number,
    public readonly completionTokens: number,
    public readonly cachedTokens: number,
    public readonly estimatedCostUsd: number,
    public readonly costSavingsPercent: number,
  ) {}

  public static zero(): TokenAccounting {
    return new TokenAccounting(0, 0, 0, 0, 0);
  }

  public get totalTokens(): number {
    return this.promptTokens + this.completionTokens + this.cachedTokens;
  }

  public accumulate(prompt: number, completion: number, cached: number, cost: number): TokenAccounting {
    const totalPrompts = this.promptTokens + prompt;
    const totalCompletions = this.completionTokens + completion;
    const totalCached = this.cachedTokens + cached;
    const totalCost = this.estimatedCostUsd + cost;
    const savings = totalCached > 0 ? Math.min(100, Math.round((totalCached / (totalPrompts + totalCached)) * 100)) : 0;

    return new TokenAccounting(
      totalPrompts,
      totalCompletions,
      totalCached,
      totalCost,
      savings,
    );
  }
}
