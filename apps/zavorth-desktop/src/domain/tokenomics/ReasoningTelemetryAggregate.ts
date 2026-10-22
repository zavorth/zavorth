import { ModelPricingDirectory } from './ModelPricingDirectory'
import {
  type ContextWindowProjections,
  type ReasoningPhase,
  type ReasoningTelemetry,
  type TokenSavings,
  type TokenUsage,
  type TurnTokenomics,
  ContextWindowProjectionsSchema,
  ReasoningTelemetrySchema,
  TokenSavingsSchema,
  TokenUsageSchema,
  TurnTokenomicsSchema
} from './TokenomicsModel'

export class ReasoningTelemetryAggregate {
  private turnId: string
  private sessionId: string
  private model: string
  private phase: ReasoningPhase = 'idle'
  private startTime = 0
  private elapsedMs = 0
  private isThinkingActive = false
  private thinkingContent?: string

  private usage: TokenUsage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    totalTokens: 0
  }

  private savings: TokenSavings = {
    originalTokens: 0,
    compactedTokens: 0,
    savedTokens: 0,
    savingsPercentage: 0,
    compressionTechnique: 'none'
  }

  constructor(turnId: string, sessionId: string, model = 'default') {
    this.turnId = turnId
    this.sessionId = sessionId
    this.model = model
    this.startTime = Date.now()
  }

  public start(): this {
    this.startTime = Date.now()
    this.isThinkingActive = true
    this.phase = 'analyzing'
    return this
  }

  public setPhase(phase: ReasoningPhase): this {
    this.phase = phase
    if (phase === 'synthesizing' || phase === 'idle') {
      this.isThinkingActive = false
    }
    return this
  }

  public updateElapsed(elapsedMs?: number): this {
    this.elapsedMs = elapsedMs !== undefined ? elapsedMs : Math.max(0, Date.now() - this.startTime)
    return this
  }

  public updateUsage(delta: Partial<TokenUsage>): this {
    const input = delta.inputTokens ?? this.usage.inputTokens
    const output = delta.outputTokens ?? this.usage.outputTokens
    const cacheRead = delta.cacheReadTokens ?? this.usage.cacheReadTokens
    const cacheWrite = delta.cacheWriteTokens ?? this.usage.cacheWriteTokens
    const total = input + output + cacheRead + cacheWrite

    this.usage = TokenUsageSchema.parse({
      inputTokens: input,
      outputTokens: output,
      cacheReadTokens: cacheRead,
      cacheWriteTokens: cacheWrite,
      totalTokens: total
    })

    return this
  }

  public recordSavings(originalTokens: number, compactedTokens: number, technique: TokenSavings['compressionTechnique']): this {
    const saved = Math.max(0, originalTokens - compactedTokens)
    const percentage = originalTokens > 0 ? Number(((saved / originalTokens) * 100).toFixed(1)) : 0

    this.savings = TokenSavingsSchema.parse({
      originalTokens,
      compactedTokens,
      savedTokens: saved,
      savingsPercentage: percentage,
      compressionTechnique: technique
    })

    return this
  }

  public setThinkingContent(content: string): this {
    this.thinkingContent = content
    return this
  }

  public computeProjections(): ContextWindowProjections {
    const rates = ModelPricingDirectory.resolveRates(this.model)
    const limit = rates.contextWindowTokens
    const used = this.usage.totalTokens
    const remaining = Math.max(0, limit - used)
    const percentage = Number(((used / limit) * 100).toFixed(1))

    let exhaustionRisk: 'low' | 'moderate' | 'critical' = 'low'
    if (percentage >= 90) exhaustionRisk = 'critical'
    else if (percentage >= 75) exhaustionRisk = 'moderate'

    return ContextWindowProjectionsSchema.parse({
      contextLimitTokens: limit,
      usedTokens: used,
      remainingTokens: remaining,
      usagePercentage: percentage,
      exhaustionRisk
    })
  }

  public getTokensPerSecond(): number {
    if (this.elapsedMs <= 0 || this.usage.outputTokens <= 0) return 0
    const seconds = this.elapsedMs / 1000
    return Number((this.usage.outputTokens / seconds).toFixed(1))
  }

  public getEstimatedCostUsd(): number {
    return ModelPricingDirectory.calculateCostUsd(this.usage, this.model)
  }

  public toTelemetry(): ReasoningTelemetry {
    return ReasoningTelemetrySchema.parse({
      turnId: this.turnId,
      sessionId: this.sessionId,
      model: this.model,
      phase: this.phase,
      elapsedMs: this.elapsedMs,
      tokensPerSecond: this.getTokensPerSecond(),
      usage: this.usage,
      savings: this.savings,
      estimatedCostUsd: this.getEstimatedCostUsd(),
      isThinkingActive: this.isThinkingActive,
      thinkingContent: this.thinkingContent
    })
  }

  public toTurnTokenomics(): TurnTokenomics {
    return TurnTokenomicsSchema.parse({
      turnId: this.turnId,
      sessionId: this.sessionId,
      model: this.model,
      usage: this.usage,
      savings: this.savings,
      projections: this.computeProjections(),
      costUsd: this.getEstimatedCostUsd(),
      durationMs: this.elapsedMs,
      timestamp: Date.now()
    })
  }
}
