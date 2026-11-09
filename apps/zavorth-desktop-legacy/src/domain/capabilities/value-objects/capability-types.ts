import { z } from 'zod'

export const EcosystemIdentitySchema = z.string().min(1).brand<'EcosystemIdentity'>()
export type EcosystemIdentity = z.infer<typeof EcosystemIdentitySchema>

export const ExtensionArchetypeSchema = z.enum([
  'connector',
  'skill',
  'mcp_service',
  'system_toolset'
])
export type ExtensionArchetype = z.infer<typeof ExtensionArchetypeSchema>

export const OperationalStatusSchema = z.enum([
  'operational',
  'standby',
  'configuration_required',
  'deactivated',
  'faulted'
])
export type OperationalStatus = z.infer<typeof OperationalStatusSchema>

export const SecurityBoundarySchema = z.enum([
  'ambient',
  'isolated_sandbox',
  'guarded_confirmation',
  'restricted_sovereign'
])
export type SecurityBoundary = z.infer<typeof SecurityBoundarySchema>

export const ParameterDeclarationSchema = z.object({
  identifier: z.string().min(1),
  datatype: z.string().min(1),
  summary: z.string().optional(),
  mandatory: z.boolean().default(false),
  fallbackValue: z.unknown().optional()
})
export type ParameterDeclaration = z.infer<typeof ParameterDeclarationSchema>
