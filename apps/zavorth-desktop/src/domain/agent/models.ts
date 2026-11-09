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
  status: 'idle' | 'thinking' | 'speaking' | 'error'
  isLeader?: boolean
  model?: string
  role?: string
  avatarColor?: string
}

export interface TokenBudgetConfig {
  maxTotalTokens: number
  maxRoundsPerSession: number
  warnThresholdRatio: number
  repetitionThreshold: number
}

export const DEFAULT_TOKEN_BUDGET: TokenBudgetConfig = {
  maxTotalTokens: 200_000,
  maxRoundsPerSession: 50,
  warnThresholdRatio: 0.8,
  repetitionThreshold: 2
}

export interface GroupTurnMessage {
  id: string
  authorId: string
  authorName: string
  authorRole: 'user' | 'agent' | 'system' | 'member'
  content: string
  timestampMs: number
  isPass?: boolean
  tokenCount?: number
}

export interface GroupChatAggregate {
  id: string
  title: string
  objective?: string
  members: AgentMemberEntity[]
  messages: GroupTurnMessage[]
  currentRound: number
  status: 'idle' | 'running' | 'paused' | 'exhausted' | 'loop_aborted' | 'settled'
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
