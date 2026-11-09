import { describe, expect, it } from 'vitest'
import { ModelPricingDirectory } from './ModelPricingDirectory'
import { ReasoningTelemetryAggregate } from './ReasoningTelemetryAggregate'

describe('ModelPricingDirectory', () => {
  it('resolves correct rates for Claude 3.7 Sonnet', () => {
    const rates = ModelPricingDirectory.resolveRates('claude-3-7-sonnet')
    expect(rates.inputPerMillionUsd).toBe(3.0)
    expect(rates.outputPerMillionUsd).toBe(15.0)
    expect(rates.contextWindowTokens).toBe(200_000)
    expect(ModelPricingDirectory.isUnmetered('claude-3-7-sonnet')).toBe(false)
  })

  it('calculates cost accurately with caching discount', () => {
    const cost = ModelPricingDirectory.calculateCostUsd(
      {
        inputTokens: 10_000, // 10k * $3/M = $0.03
        outputTokens: 2_000, // 2k * $15/M = $0.03
        cacheReadTokens: 50_000, // 50k * $0.3/M = $0.015
        cacheWriteTokens: 0,
        totalTokens: 62_000
      },
      'claude-3-7-sonnet'
    )
    expect(cost).toBe(0.075)
  })

  it('resolves zero cost for local/ollama models', () => {
    const rates = ModelPricingDirectory.resolveRates('ollama/llama-3.3')
    expect(rates.inputPerMillionUsd).toBe(0)
    expect(rates.outputPerMillionUsd).toBe(0)
    expect(ModelPricingDirectory.isLocalModel('ollama/llama-3.3')).toBe(true)
    expect(ModelPricingDirectory.isUnmetered('ollama/llama-3.3')).toBe(false)
  })

  it('identifies unmetered models honestly without fake fallback pricing', () => {
    const unknownModel = 'gemini-4-unreleased-argon'
    expect(ModelPricingDirectory.isUnmetered(unknownModel)).toBe(true)
    const rates = ModelPricingDirectory.resolveRates(unknownModel)
    expect(rates.inputPerMillionUsd).toBe(0)
    expect(rates.outputPerMillionUsd).toBe(0)

    const cost = ModelPricingDirectory.calculateCostUsd(
      {
        inputTokens: 10_000,
        outputTokens: 2_000,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        totalTokens: 12_000
      },
      unknownModel
    )
    expect(cost).toBe(0)
  })

  it('updates rates dynamically via setModelRates', async () => {
    const customModel = 'custom-user-finetune'
    expect(ModelPricingDirectory.isUnmetered(customModel)).toBe(true)

    const res = await ModelPricingDirectory.setModelRates(customModel, {
      inputPerMillionUsd: 1.5,
      outputPerMillionUsd: 6.0,
      cacheReadPerMillionUsd: 0.15
    })
    expect(res.ok).toBe(true)
    expect(ModelPricingDirectory.isUnmetered(customModel)).toBe(false)

    const cost = ModelPricingDirectory.calculateCostUsd(
      {
        inputTokens: 1_000_000,
        outputTokens: 500_000,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        totalTokens: 1_500_000
      },
      customModel
    )
    // 1M * 1.5 + 0.5M * 6.0 = 1.5 + 3.0 = 4.5
    expect(cost).toBe(4.5)
  })
})

describe('ReasoningTelemetryAggregate', () => {
  it('tracks reasoning phases and tokens per second accurately', () => {
    const aggregate = new ReasoningTelemetryAggregate('turn-1', 'session-1', 'claude-3-7-sonnet')
    aggregate.start()
    aggregate.setPhase('executing')
    aggregate.updateElapsed(2000) // 2 seconds
    aggregate.updateUsage({ inputTokens: 500, outputTokens: 100 })

    expect(aggregate.getTokensPerSecond()).toBe(50.0)
    const telemetry = aggregate.toTelemetry()
    expect(telemetry.phase).toBe('executing')
    expect(telemetry.usage.totalTokens).toBe(600)
    expect(telemetry.isThinkingActive).toBe(true)
  })

  it('calculates savings percentage and context projections', () => {
    const aggregate = new ReasoningTelemetryAggregate('turn-2', 'session-2', 'gpt-4o')
    aggregate.updateUsage({ inputTokens: 100_000, outputTokens: 20_000 })
    aggregate.recordSavings(10_000, 2_000, 'intra_turn') // saved 80%

    const tokenomics = aggregate.toTurnTokenomics()
    expect(tokenomics.savings.savedTokens).toBe(8_000)
    expect(tokenomics.savings.savingsPercentage).toBe(80.0)
    expect(tokenomics.projections.exhaustionRisk).toBe('critical') // 120k / 128k = 93.8%
  })
})
