import { z } from 'zod'

export const ReasoningPhaseSchema = z.enum([
  'idle',
  'analyzing',
  'planning',
  'executing',
  'reflecting',
  'synthesizing'
])

export type ReasoningPhase = z.infer<typeof ReasoningPhaseSchema>

export const TokenUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative().default(0),
  outputTokens: z.number().int().nonnegative().default(0),
  cacheReadTokens: z.number().int().nonnegative().default(0),
  cacheWriteTokens: z.number().int().nonnegative().default(0),
  totalTokens: z.number().int().nonnegative().default(0)
})

export type TokenUsage = z.infer<typeof TokenUsageSchema>

export const TokenSavingsSchema = z.object({
  originalTokens: z.number().int().nonnegative().default(0),
  compactedTokens: z.number().int().nonnegative().default(0),
  savedTokens: z.number().int().nonnegative().default(0),
  savingsPercentage: z.number().nonnegative().default(0),
  compressionTechnique: z.enum(['none', 'intra_turn', 'output_filter', 'context_compaction']).default('none')
})

export type TokenSavings = z.infer<typeof TokenSavingsSchema>

export const ContextWindowProjectionsSchema = z.object({
  contextLimitTokens: z.number().int().positive().default(200_000),
  usedTokens: z.number().int().nonnegative().default(0),
  remainingTokens: z.number().int().nonnegative().default(200_000),
  usagePercentage: z.number().nonnegative().default(0),
  exhaustionRisk: z.enum(['low', 'moderate', 'critical']).default('low')
})

export type ContextWindowProjections = z.infer<typeof ContextWindowProjectionsSchema>

export const ReasoningTelemetrySchema = z.object({
  turnId: z.string().min(1),
  sessionId: z.string().min(1),
  model: z.string().default('default'),
  phase: ReasoningPhaseSchema.default('idle'),
  elapsedMs: z.number().nonnegative().default(0),
  tokensPerSecond: z.number().nonnegative().default(0),
  usage: TokenUsageSchema.default({
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    totalTokens: 0
  }),
  savings: TokenSavingsSchema.default({
    originalTokens: 0,
    compactedTokens: 0,
    savedTokens: 0,
    savingsPercentage: 0,
    compressionTechnique: 'none'
  }),
  estimatedCostUsd: z.number().nonnegative().default(0),
  isThinkingActive: z.boolean().default(false),
  thinkingContent: z.string().optional()
})

export type ReasoningTelemetry = z.infer<typeof ReasoningTelemetrySchema>

export const TurnTokenomicsSchema = z.object({
  turnId: z.string().min(1),
  sessionId: z.string().min(1),
  model: z.string(),
  usage: TokenUsageSchema,
  savings: TokenSavingsSchema,
  projections: ContextWindowProjectionsSchema,
  costUsd: z.number().nonnegative(),
  durationMs: z.number().nonnegative(),
  timestamp: z.number().int().positive()
})

export type TurnTokenomics = z.infer<typeof TurnTokenomicsSchema>

export interface ModelPricingRates {
  inputPerMillionUsd: number
  outputPerMillionUsd: number
  cacheReadPerMillionUsd: number
  contextWindowTokens: number
}
