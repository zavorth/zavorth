import {
  type UniversalCapabilityItem,
  UniversalCapabilityItemSchema,
  type CapabilityKind,
  type CapabilityReadiness,
  type CapabilityRisk
} from './CapabilityModel'

export class CapabilityAggregate {
  private item: UniversalCapabilityItem

  private constructor(item: UniversalCapabilityItem) {
    this.item = UniversalCapabilityItemSchema.parse(item)
  }

  public static create(input: UniversalCapabilityItem): CapabilityAggregate {
    return new CapabilityAggregate(input)
  }

  public get snapshot(): Readonly<UniversalCapabilityItem> {
    return { ...this.item }
  }

  public get id(): string {
    return this.item.id
  }

  public get label(): string {
    return this.item.label
  }

  public get kind(): CapabilityKind {
    return this.item.kind
  }

  public get readiness(): CapabilityReadiness {
    return this.item.readiness
  }

  public get riskLevel(): CapabilityRisk {
    return this.item.riskLevel
  }

  public get isEnabled(): boolean {
    return this.item.enabled
  }

  public get isReady(): boolean {
    return this.item.enabled && this.item.readiness === 'ready'
  }

  public get isGoverned(): boolean {
    return (
      this.item.requiresApproval ||
      this.item.riskLevel === 'high' ||
      this.item.riskLevel === 'critical'
    )
  }

  public toggleEnabled(): boolean {
    const nextState = !this.item.enabled
    this.item = {
      ...this.item,
      enabled: nextState,
      readiness: nextState
        ? this.item.readiness === 'disabled'
          ? 'ready'
          : this.item.readiness
        : 'disabled'
    }
    return this.item.enabled
  }

  public validateParameters(params: Record<string, unknown>): {
    valid: boolean
    missingRequired: string[]
  } {
    const missing: string[] = []
    const parameters = this.item.parameters ?? []

    for (const param of parameters) {
      if (param.required) {
        const val = params[param.name]
        if (val === undefined || val === null || val === '') {
          missing.push(param.name)
        }
      }
    }

    return {
      valid: missing.length === 0,
      missingRequired: missing
    }
  }

  public recordExecution(timestamp: string = new Date().toISOString()): void {
    this.item = {
      ...this.item,
      executionCount: this.item.executionCount + 1,
      lastExecutedAt: timestamp
    }
  }

  public toJSON(): UniversalCapabilityItem {
    return { ...this.item }
  }
}
