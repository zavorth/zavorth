import type { ModelPricingRates, TokenUsage } from './TokenomicsModel'

export class ModelPricingDirectory {
  private static readonly RATES: Record<string, ModelPricingRates> = {
    // Anthropic Models
    'claude-3-7-sonnet': {
      inputPerMillionUsd: 3.0,
      outputPerMillionUsd: 15.0,
      cacheReadPerMillionUsd: 0.3,
      contextWindowTokens: 200_000
    },
    'claude-3-5-sonnet': {
      inputPerMillionUsd: 3.0,
      outputPerMillionUsd: 15.0,
      cacheReadPerMillionUsd: 0.3,
      contextWindowTokens: 200_000
    },
    'claude-3-5-haiku': {
      inputPerMillionUsd: 0.8,
      outputPerMillionUsd: 4.0,
      cacheReadPerMillionUsd: 0.08,
      contextWindowTokens: 200_000
    },

    // OpenAI Models
    'gpt-4o': {
      inputPerMillionUsd: 2.5,
      outputPerMillionUsd: 10.0,
      cacheReadPerMillionUsd: 1.25,
      contextWindowTokens: 128_000
    },
    'gpt-4o-mini': {
      inputPerMillionUsd: 0.15,
      outputPerMillionUsd: 0.6,
      cacheReadPerMillionUsd: 0.075,
      contextWindowTokens: 128_000
    },
    o1: {
      inputPerMillionUsd: 15.0,
      outputPerMillionUsd: 60.0,
      cacheReadPerMillionUsd: 7.5,
      contextWindowTokens: 200_000
    },
    'o3-mini': {
      inputPerMillionUsd: 1.1,
      outputPerMillionUsd: 4.4,
      cacheReadPerMillionUsd: 0.55,
      contextWindowTokens: 200_000
    },

    // Google Gemini Models
    'gemini-2.5-pro': {
      inputPerMillionUsd: 1.25,
      outputPerMillionUsd: 5.0,
      cacheReadPerMillionUsd: 0.3125,
      contextWindowTokens: 1_000_000
    },
    'gemini-2.0-flash': {
      inputPerMillionUsd: 0.1,
      outputPerMillionUsd: 0.4,
      cacheReadPerMillionUsd: 0.025,
      contextWindowTokens: 1_000_000
    },

    // DeepSeek Models
    'deepseek-r1': {
      inputPerMillionUsd: 0.55,
      outputPerMillionUsd: 2.19,
      cacheReadPerMillionUsd: 0.14,
      contextWindowTokens: 64_000
    },
    'deepseek-v3': {
      inputPerMillionUsd: 0.14,
      outputPerMillionUsd: 0.28,
      cacheReadPerMillionUsd: 0.014,
      contextWindowTokens: 64_000
    }
  }

  private static readonly DEFAULT_RATES: ModelPricingRates = {
    inputPerMillionUsd: 2.0,
    outputPerMillionUsd: 8.0,
    cacheReadPerMillionUsd: 0.5,
    contextWindowTokens: 128_000
  }

  private static readonly LOCAL_RATES: ModelPricingRates = {
    inputPerMillionUsd: 0,
    outputPerMillionUsd: 0,
    cacheReadPerMillionUsd: 0,
    contextWindowTokens: 32_000
  }

  public static resolveRates(modelName: string): ModelPricingRates {
    const normalized = (modelName ?? '').trim().toLowerCase()

    if (!normalized || normalized.includes('local') || normalized.includes('ollama') || normalized.includes('lmstudio')) {
      return this.LOCAL_RATES
    }

    // Direct match
    for (const [key, rates] of Object.entries(this.RATES)) {
      if (normalized === key || normalized.includes(key)) {
        return rates
      }
    }

    // Heuristic fallback based on family
    if (normalized.includes('haiku') || normalized.includes('mini') || normalized.includes('flash')) {
      return {
        inputPerMillionUsd: 0.5,
        outputPerMillionUsd: 2.0,
        cacheReadPerMillionUsd: 0.1,
        contextWindowTokens: 128_000
      }
    }

    if (normalized.includes('o1') || normalized.includes('r1') || normalized.includes('reason')) {
      return {
        inputPerMillionUsd: 5.0,
        outputPerMillionUsd: 20.0,
        cacheReadPerMillionUsd: 1.5,
        contextWindowTokens: 200_000
      }
    }

    return this.DEFAULT_RATES
  }

  public static calculateCostUsd(usage: TokenUsage, modelName: string): number {
    const rates = this.resolveRates(modelName)
    const inputCost = (usage.inputTokens / 1_000_000) * rates.inputPerMillionUsd
    const outputCost = (usage.outputTokens / 1_000_000) * rates.outputPerMillionUsd
    const cacheCost = (usage.cacheReadTokens / 1_000_000) * rates.cacheReadPerMillionUsd

    const total = inputCost + outputCost + cacheCost
    return Number(total.toFixed(6))
  }
}
