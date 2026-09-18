export interface AgentSkill {
  name: string
  description: string
  enabled: boolean
  source?: 'workspace' | 'global' | 'system'
  path?: string
}

export interface AgentToolset {
  name: string
  description: string
  tools: string[]
  enabled: boolean
}

export interface AgentProfileAggregate {
  key: string
  name: string
  description?: string
  model: string
  systemPrompt?: string
  skills: Record<string, boolean>
  toolsets: Record<string, boolean>
  isDefault: boolean
}
