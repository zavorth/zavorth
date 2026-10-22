import { z } from 'zod'

export const BotSynthesisIntentSchema = z.object({
  userIntent: z.string().min(3, 'Intent must contain at least 3 characters'),
  requestedId: z.string().optional(),
  modelPreference: z.string().nullable().optional(),
  targetRole: z.string().optional()
})

export type BotSynthesisIntent = z.infer<typeof BotSynthesisIntentSchema>

export interface BotSynthesisResult {
  readonly id: string
  readonly name: string
  readonly role: string
  readonly avatar: string
  readonly systemPrompt: string
  readonly allowedTools: string[]
  readonly isolationMode: 'direct' | 'docker' | 'temp-worktree' | 'wsl'
  readonly metadata: {
    compiledFromIntent: string
    synthesizedBy: string
    compiledAt: string
  }
}
