import { z } from 'zod'

import {
  type EcosystemIdentity,
  EcosystemIdentitySchema,
  type ExtensionArchetype,
  ExtensionArchetypeSchema,
  type OperationalStatus,
  OperationalStatusSchema,
  type ParameterDeclaration,
  ParameterDeclarationSchema,
  type SecurityBoundary,
  SecurityBoundarySchema
} from '../value-objects/capability-types'

export const EcosystemFeatureDescriptorSchema = z.object({
  identity: EcosystemIdentitySchema,
  displayName: z.string().min(1),
  archetype: ExtensionArchetypeSchema,
  synopsis: z.string().min(1),
  domainDomain: z.string().default('General'),
  status: OperationalStatusSchema.default('operational'),
  boundary: SecurityBoundarySchema.default('ambient'),
  enabled: z.boolean().default(true),
  parameters: z.array(ParameterDeclarationSchema).default([]),
  provenance: z.enum(['native_core', 'mcp_bridge', 'curated_skill', 'external_connector']).default('native_core'),
  taxonomy: z.array(z.string()).default([]),
  usageFrequency: z.number().default(0),
  lastInvokedTimestamp: z.number().nullable().optional(),
  properties: z.record(z.string(), z.unknown()).default({})
})

export type EcosystemFeatureDescriptor = z.infer<typeof EcosystemFeatureDescriptorSchema>

export class EcosystemFeatureAggregate {
  private readonly data: EcosystemFeatureDescriptor

  constructor(descriptor: EcosystemFeatureDescriptor) {
    this.data = EcosystemFeatureDescriptorSchema.parse(descriptor)
  }

  get identity(): EcosystemIdentity {
    return this.data.identity
  }

  get displayName(): string {
    return this.data.displayName
  }

  get archetype(): ExtensionArchetype {
    return this.data.archetype
  }

  get synopsis(): string {
    return this.data.synopsis
  }

  get domainDomain(): string {
    return this.data.domainDomain
  }

  get status(): OperationalStatus {
    return this.data.status
  }

  get isOperational(): boolean {
    return this.data.status === 'operational' && this.data.enabled
  }

  get isEnabled(): boolean {
    return this.data.enabled
  }

  get boundary(): SecurityBoundary {
    return this.data.boundary
  }

  get provenance(): EcosystemFeatureDescriptor['provenance'] {
    return this.data.provenance
  }

  get taxonomy(): readonly string[] {
    return this.data.taxonomy
  }

  public toggleActivation(forceState?: boolean): EcosystemFeatureAggregate {
    const nextEnabled = forceState !== undefined ? forceState : !this.data.enabled
    return new EcosystemFeatureAggregate({
      ...this.data,
      enabled: nextEnabled,
      status: nextEnabled ? 'operational' : 'deactivated'
    })
  }

  public recordInvocation(timestamp: number = Date.now()): EcosystemFeatureAggregate {
    return new EcosystemFeatureAggregate({
      ...this.data,
      usageFrequency: this.data.usageFrequency + 1,
      lastInvokedTimestamp: timestamp
    })
  }

  public toJSON(): EcosystemFeatureDescriptor {
    return { ...this.data }
  }
}
