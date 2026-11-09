import {
  type BotPersona,
  BotPersonaSchema,
  type CreateBotPersonaInput,
  type PersonaIsolationMode,
  type PersonaPosture,
  type UpdateBotPersonaInput
} from './BotPersona'

export class BotPersonaAggregate {
  private persona: BotPersona

  private constructor(persona: BotPersona) {
    this.persona = BotPersonaSchema.parse(persona)
  }

  public static create(input: CreateBotPersonaInput): BotPersonaAggregate {
    const now = new Date().toISOString()
    const cleanId = input.id.toLowerCase().trim().replace(/[^a-z0-9-_]/g, '-')
    
    const rawPersona: BotPersona = {
      id: cleanId,
      name: input.name.trim(),
      role: input.role.trim(),
      avatar: input.avatar?.trim() || 'robot',
      systemPrompt: input.systemPrompt.trim(),
      modelPreference: input.modelPreference ?? null,
      allowedTools: input.allowedTools ? [...input.allowedTools] : ['read_file'],
      allowedDomains: input.allowedDomains ? [...input.allowedDomains] : null,
      isolationMode: input.isolationMode ?? 'direct',
      passiveInspectionEnabled: input.passiveInspectionEnabled ?? false,
      scheduleRoutines: input.scheduleRoutines ? [...input.scheduleRoutines] : [],
      posture: input.posture ? { ...input.posture } : { caution: 0.5, directness: 0.8 },
      metadata: input.metadata ? { ...input.metadata } : {},
      createdAt: now,
      updatedAt: now
    }

    return new BotPersonaAggregate(rawPersona)
  }

  public static fromExisting(persona: BotPersona): BotPersonaAggregate {
    return new BotPersonaAggregate(persona)
  }

  public get snapshot(): Readonly<BotPersona> {
    return { ...this.persona }
  }

  public toJSON(): BotPersona {
    return { ...this.persona }
  }

  public get id(): string {
    return this.persona.id
  }

  public get name(): string {
    return this.persona.name
  }

  public get role(): string {
    return this.persona.role
  }

  public get avatar(): string {
    return this.persona.avatar
  }

  public get systemPrompt(): string {
    return this.persona.systemPrompt
  }

  public get allowedTools(): readonly string[] {
    return this.persona.allowedTools ?? []
  }

  public get isolationMode(): PersonaIsolationMode {
    return this.persona.isolationMode
  }

  public get posture(): PersonaPosture | undefined {
    return this.persona.posture ? { ...this.persona.posture } : undefined
  }

  public update(input: UpdateBotPersonaInput): void {
    const now = new Date().toISOString()
    const updated: BotPersona = {
      ...this.persona,
      name: input.name !== undefined ? input.name.trim() : this.persona.name,
      role: input.role !== undefined ? input.role.trim() : this.persona.role,
      avatar: input.avatar !== undefined ? input.avatar.trim() : this.persona.avatar,
      systemPrompt: input.systemPrompt !== undefined ? input.systemPrompt.trim() : this.persona.systemPrompt,
      modelPreference: input.modelPreference !== undefined ? input.modelPreference : this.persona.modelPreference,
      allowedTools: input.allowedTools !== undefined && input.allowedTools !== null ? [...input.allowedTools] : this.persona.allowedTools,
      allowedDomains: input.allowedDomains !== undefined ? input.allowedDomains : this.persona.allowedDomains,
      isolationMode: input.isolationMode !== undefined ? input.isolationMode : this.persona.isolationMode,
      passiveInspectionEnabled: input.passiveInspectionEnabled !== undefined ? input.passiveInspectionEnabled : this.persona.passiveInspectionEnabled,
      scheduleRoutines: input.scheduleRoutines !== undefined ? [...input.scheduleRoutines] : this.persona.scheduleRoutines,
      posture: input.posture !== undefined ? { ...input.posture } : this.persona.posture,
      metadata: input.metadata !== undefined ? { ...input.metadata } : this.persona.metadata,
      updatedAt: now
    }

    this.persona = BotPersonaSchema.parse(updated)
  }

  public toggleTool(toolName: string): boolean {
    const current = new Set(this.persona.allowedTools ?? [])
    let isAdded = false

    if (current.has(toolName)) {
      current.delete(toolName)
      isAdded = false
    } else {
      current.add(toolName)
      isAdded = true
    }

    this.update({ allowedTools: Array.from(current) })
    return isAdded
  }

  public hasTool(toolName: string): boolean {
    return (this.persona.allowedTools ?? []).includes(toolName)
  }

  public compilePostureDirectives(): string {
    if (!this.persona.posture) return ''
    const entries = Object.entries(this.persona.posture)
    if (entries.length === 0) return ''

    const lines = entries.map(([trait, score]) => {
      const level = score >= 0.8 ? 'High' : score >= 0.4 ? 'Moderate' : 'Low'
      return `- ${trait}: ${(score * 100).toFixed(0)}% (${level} affinity)`
    })

    return `# Behavioral Posture Guidelines:\n${lines.join('\n')}`
  }

  public compileFullPrompt(): string {
    const base = this.persona.systemPrompt.trim()
    const posture = this.compilePostureDirectives()

    if (!posture) return base
    return `${base}\n\n${posture}`
  }
}
