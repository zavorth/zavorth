import type { ModelPricingRates, TokenUsage } from './TokenomicsModel'

export interface ResolvedModelPricingResult {
  rates: ModelPricingRates
  isUnmetered: boolean
}

export class ModelPricingDirectory {
  private static readonly LOCAL_RATES: ModelPricingRates = {
    inputPerMillionUsd: 0,
    outputPerMillionUsd: 0,
    cacheReadPerMillionUsd: 0,
    contextWindowTokens: 32_000
  }

  private static readonly UNMETERED_RATES: ModelPricingRates = {
    inputPerMillionUsd: 0,
    outputPerMillionUsd: 0,
    cacheReadPerMillionUsd: 0,
    contextWindowTokens: 128_000
  }

  // In-memory cache seeded with standard foundational models
  private static readonly cache: Map<string, ResolvedModelPricingResult> = new Map([
    [
      'claude-3-7-sonnet',
      {
        rates: {
          inputPerMillionUsd: 3.0,
          outputPerMillionUsd: 15.0,
          cacheReadPerMillionUsd: 0.3,
          contextWindowTokens: 200_000
        },
        isUnmetered: false
      }
    ],
    [
      'claude-3-5-sonnet',
      {
        rates: {
          inputPerMillionUsd: 3.0,
          outputPerMillionUsd: 15.0,
          cacheReadPerMillionUsd: 0.3,
          contextWindowTokens: 200_000
        },
        isUnmetered: false
      }
    ],
    [
      'claude-3-5-haiku',
      {
        rates: {
          inputPerMillionUsd: 0.8,
          outputPerMillionUsd: 4.0,
          cacheReadPerMillionUsd: 0.08,
          contextWindowTokens: 200_000
        },
        isUnmetered: false
      }
    ],
    [
      'gpt-4o',
      {
        rates: {
          inputPerMillionUsd: 2.5,
          outputPerMillionUsd: 10.0,
          cacheReadPerMillionUsd: 1.25,
          contextWindowTokens: 128_000
        },
        isUnmetered: false
      }
    ],
    [
      'gpt-4o-mini',
      {
        rates: {
          inputPerMillionUsd: 0.15,
          outputPerMillionUsd: 0.6,
          cacheReadPerMillionUsd: 0.075,
          contextWindowTokens: 128_000
        },
        isUnmetered: false
      }
    ],
    [
      'gemini-2.5-pro',
      {
        rates: {
          inputPerMillionUsd: 1.25,
          outputPerMillionUsd: 5.0,
          cacheReadPerMillionUsd: 0.3125,
          contextWindowTokens: 1_000_000
        },
        isUnmetered: false
      }
    ],
    [
      'gemini-2.0-flash',
      {
        rates: {
          inputPerMillionUsd: 0.1,
          outputPerMillionUsd: 0.4,
          cacheReadPerMillionUsd: 0.025,
          contextWindowTokens: 1_000_000
        },
        isUnmetered: false
      }
    ],
    [
      'deepseek-r1',
      {
        rates: {
          inputPerMillionUsd: 0.55,
          outputPerMillionUsd: 2.19,
          cacheReadPerMillionUsd: 0.14,
          contextWindowTokens: 64_000
        },
        isUnmetered: false
      }
    ],
    [
      'deepseek-v3',
      {
        rates: {
          inputPerMillionUsd: 0.14,
          outputPerMillionUsd: 0.28,
          cacheReadPerMillionUsd: 0.014,
          contextWindowTokens: 64_000
        },
        isUnmetered: false
      }
    ]
  ])

  private static inFlightFetches: Map<string, Promise<ResolvedModelPricingResult>> = new Map()

  public static isLocalModel(modelName: string): boolean {
    const normalized = (modelName ?? '').trim().toLowerCase()
    return (
      !normalized ||
      normalized.includes('local') ||
      normalized.includes('ollama') ||
      normalized.includes('lmstudio')
    )
  }

  public static isUnmetered(modelName: string): boolean {
    if (this.isLocalModel(modelName)) return false
    const normalized = (modelName ?? '').trim().toLowerCase()
    const entry = this.findCachedEntry(normalized)
    if (entry) {
      return entry.isUnmetered
    }
    // If not in cache, kick off background IPC resolution
    void this.resolveRatesAsync(modelName)
    return true
  }

  private static findCachedEntry(normalized: string): ResolvedModelPricingResult | undefined {
    if (this.cache.has(normalized)) {
      return this.cache.get(normalized)
    }
    for (const [key, value] of this.cache.entries()) {
      if (normalized === key || normalized.endsWith('/' + key) || key.endsWith('/' + normalized)) {
        return value
      }
    }
    return undefined
  }

  public static registerRates(modelName: string, rates: ModelPricingRates, isUnmetered = false): void {
    const normalized = (modelName ?? '').trim().toLowerCase()
    this.cache.set(normalized, { rates, isUnmetered })
  }

  public static resolveRates(modelName: string): ModelPricingRates {
    const normalized = (modelName ?? '').trim().toLowerCase()

    if (this.isLocalModel(normalized)) {
      return this.LOCAL_RATES
    }

    const cached = this.findCachedEntry(normalized)
    if (cached) {
      return cached.rates
    }

    // Trigger async fetch for subsequent calls
    void this.resolveRatesAsync(modelName)

    return this.UNMETERED_RATES
  }

  public static async resolveRatesAsync(modelName: string): Promise<ResolvedModelPricingResult> {
    const normalized = (modelName ?? '').trim().toLowerCase()

    if (this.isLocalModel(normalized)) {
      return { rates: this.LOCAL_RATES, isUnmetered: false }
    }

    const cached = this.findCachedEntry(normalized)
    if (cached && !cached.isUnmetered) {
      return cached
    }

    const inFlight = this.inFlightFetches.get(normalized)
    if (inFlight) {
      return inFlight
    }

    const fetchPromise = (async (): Promise<ResolvedModelPricingResult> => {
      try {
        if (typeof window !== 'undefined' && window.zavorthDesktop?.tokenomics?.getModelRates) {
          const res = await window.zavorthDesktop.tokenomics.getModelRates({ model: modelName })
          if (res.ok && res.rates) {
            const isUnmetered = Boolean(res.isUnmetered)
            const result: ResolvedModelPricingResult = {
              rates: res.rates,
              isUnmetered
            }
            this.cache.set(normalized, result)
            return result
          }
        }
      } catch {
        // Fallback to unmetered
      } finally {
        this.inFlightFetches.delete(normalized)
      }

      const unmeteredResult: ResolvedModelPricingResult = {
        rates: this.UNMETERED_RATES,
        isUnmetered: true
      }
      this.cache.set(normalized, unmeteredResult)
      return unmeteredResult
    })()

    this.inFlightFetches.set(normalized, fetchPromise)
    return fetchPromise
  }

  public static async setModelRates(
    modelName: string,
    rates: {
      inputPerMillionUsd: number
      outputPerMillionUsd: number
      cacheReadPerMillionUsd?: number
      contextWindowTokens?: number
    }
  ): Promise<{ ok: boolean; rates?: ModelPricingRates; error?: string }> {
    const normalized = (modelName ?? '').trim().toLowerCase()

    try {
      if (typeof window !== 'undefined' && window.zavorthDesktop?.tokenomics?.setModelRates) {
        const res = await window.zavorthDesktop.tokenomics.setModelRates({
          model: modelName,
          rates
        })
        if (res.ok && res.rates) {
          this.cache.set(normalized, {
            rates: res.rates,
            isUnmetered: false
          })
          return { ok: true, rates: res.rates }
        }
        return { ok: false, error: res.error ?? 'Failed to update rates via desktop IPC' }
      }

      // In-memory fallback if outside desktop shell
      const fullRates: ModelPricingRates = {
        inputPerMillionUsd: rates.inputPerMillionUsd,
        outputPerMillionUsd: rates.outputPerMillionUsd,
        cacheReadPerMillionUsd: rates.cacheReadPerMillionUsd ?? 0,
        contextWindowTokens: rates.contextWindowTokens ?? 128_000
      }
      this.cache.set(normalized, { rates: fullRates, isUnmetered: false })
      return { ok: true, rates: fullRates }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { ok: false, error: message }
    }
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
