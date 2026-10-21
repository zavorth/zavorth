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

export interface AgentMemberEntity {
  id: string
  name: string
  handle: string
  role?: string
  avatarUrl?: string
  avatarColor?: string
  model?: string
  isLeader?: boolean
  status: 'idle' | 'thinking' | 'speaking' | 'passed'
}

export interface GroupTurnMessage {
  id: string
  authorId: string
  authorName: string
  authorRole: 'member' | 'user' | 'system'
  content: string
  timestampMs: number
  isPass: boolean
  tokenCount?: number
}

export interface TokenBudgetConfig {
  maxRoundsPerSession: number
  maxTokensPerTurn: number
  maxTotalTokens: number
  repetitionThreshold: number
}

export const DEFAULT_TOKEN_BUDGET: TokenBudgetConfig = {
  maxRoundsPerSession: 8,
  maxTokensPerTurn: 4096,
  maxTotalTokens: 65536,
  repetitionThreshold: 2
}

export type GroupChatStatus = 'idle' | 'running' | 'paused' | 'settled' | 'loop_aborted'

export interface GroupChatAggregate {
  id: string
  title: string
  objective?: string
  members: AgentMemberEntity[]
  messages: GroupTurnMessage[]
  currentRound: number
  status: GroupChatStatus
  budgetConfig: TokenBudgetConfig
  totalTokensUsed: number
  lastSpeakerId?: string
}

export interface TurnOrchestrationDecision {
  nextMember: AgentMemberEntity | null
  roundAdvanced: boolean
  isSettled: boolean
  loopDetected: boolean
  reason: string
}
