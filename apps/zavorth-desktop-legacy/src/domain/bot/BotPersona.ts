import { z } from 'zod'

export const PersonaIsolationModeSchema = z.enum(['direct', 'docker', 'temp-worktree', 'wsl'])
export type PersonaIsolationMode = z.infer<typeof PersonaIsolationModeSchema>

export const PersonaPostureSchema = z.record(z.string().min(1), z.number().min(0).max(1))
export type PersonaPosture = z.infer<typeof PersonaPostureSchema>

export const PersonaRoutineSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  cronExpression: z.string().min(1),
  taskPrompt: z.string().min(1),
  targetChannel: z.string().nullable().optional(),
  enabled: z.boolean().default(true),
  lastRunAt: z.string().nullable().optional()
})
export type PersonaRoutine = z.infer<typeof PersonaRoutineSchema>

export const BotPersonaSchema = z.object({
  id: z.string().min(1).regex(/^[a-z0-9-_]+$/, 'ID must contain only lowercase alphanumeric, dash or underscore'),
  name: z.string().min(1, 'Name is required'),
  role: z.string().min(1, 'Role is required'),
  avatar: z.string().default('robot'),
  systemPrompt: z.string().min(1, 'System prompt is required'),
  modelPreference: z.string().nullable().optional(),
  allowedTools: z.array(z.string()).nullable().optional(),
  allowedDomains: z.array(z.string()).nullable().optional(),
  isolationMode: PersonaIsolationModeSchema.default('direct'),
  passiveInspectionEnabled: z.boolean().default(false),
  scheduleRoutines: z.array(PersonaRoutineSchema).default([]),
  posture: PersonaPostureSchema.optional(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1)
})

export type BotPersona = z.infer<typeof BotPersonaSchema>

export interface CreateBotPersonaInput {
  id: string
  name: string
  role: string
  avatar?: string
  systemPrompt: string
  modelPreference?: string | null
  allowedTools?: string[] | null
  allowedDomains?: string[] | null
  isolationMode?: PersonaIsolationMode
  passiveInspectionEnabled?: boolean
  scheduleRoutines?: PersonaRoutine[]
  posture?: PersonaPosture
  metadata?: Record<string, unknown>
}

export interface UpdateBotPersonaInput {
  name?: string
  role?: string
  avatar?: string
  systemPrompt?: string
  modelPreference?: string | null
  allowedTools?: string[] | null
  allowedDomains?: string[] | null
  isolationMode?: PersonaIsolationMode
  passiveInspectionEnabled?: boolean
  scheduleRoutines?: PersonaRoutine[]
  posture?: PersonaPosture
  metadata?: Record<string, unknown>
}
