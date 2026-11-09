import { z } from 'zod'

export const CapabilityKindSchema = z.enum([
  'tool',
  'mcp',
  'skill',
  'channel',
  'provider',
  'workflow'
])
export type CapabilityKind = z.infer<typeof CapabilityKindSchema>

export const CapabilityReadinessSchema = z.enum([
  'ready',
  'partial',
  'needs_configuration',
  'disabled',
  'blocked'
])
export type CapabilityReadiness = z.infer<typeof CapabilityReadinessSchema>

export const CapabilityRiskSchema = z.enum(['low', 'medium', 'high', 'critical'])
export type CapabilityRisk = z.infer<typeof CapabilityRiskSchema>

export const CapabilityParameterSchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
  description: z.string().optional(),
  required: z.boolean().default(false),
  defaultValue: z.unknown().optional()
})
export type CapabilityParameter = z.infer<typeof CapabilityParameterSchema>

export const UniversalCapabilityItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  kind: CapabilityKindSchema,
  description: z.string().min(1),
  category: z.string().default('General'),
  readiness: CapabilityReadinessSchema.default('ready'),
  riskLevel: CapabilityRiskSchema.default('low'),
  requiresApproval: z.boolean().default(false),
  enabled: z.boolean().default(true),
  parameters: z.array(CapabilityParameterSchema).default([]),
  source: z.enum(['builtin', 'mcp', 'skill', 'custom', 'channel']).default('builtin'),
  tags: z.array(z.string()).default([]),
  executionCount: z.number().default(0),
  lastExecutedAt: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).default({})
})
export type UniversalCapabilityItem = z.infer<typeof UniversalCapabilityItemSchema>

export const SandboxTestRequestSchema = z.object({
  capabilityId: z.string().min(1),
  parameters: z.record(z.string(), z.unknown()).default({})
})
export type SandboxTestRequest = z.infer<typeof SandboxTestRequestSchema>

export const SandboxTestResultSchema = z.object({
  capabilityId: z.string().min(1),
  ok: z.boolean(),
  durationMs: z.number().min(0),
  output: z.unknown().optional(),
  error: z.string().optional(),
  timestamp: z.string().min(1)
})
export type SandboxTestResult = z.infer<typeof SandboxTestResultSchema>

export interface CapabilitySummaryStats {
  total: number
  ready: number
  needsConfig: number
  disabled: number
  mcpCount: number
  skillCount: number
  toolCount: number
  highRiskCount: number
}
