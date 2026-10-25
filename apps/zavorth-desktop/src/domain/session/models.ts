export type SessionStatus = 'idle' | 'working' | 'waiting' | 'error'

export interface SessionTurn {
  id: string
  status: 'idle' | 'thinking' | 'streaming' | 'executing' | 'error'
  startedAt: number
  endedAt?: number
  userPrompt: string
  assistantResponse?: string
  toolCalls?: ToolExecutionSummary[]
}

export interface ToolExecutionSummary {
  toolName: string
  status: 'running' | 'success' | 'failed'
  callId?: string
  inputPreview?: string
  outputPreview?: string
}

export interface SessionAggregate {
  id: string
  key: string
  profileKey: string
  title: string
  model: string
  workspaceCwd: string
  status: SessionStatus
  createdAt: number
  updatedAt: number
  messageCount: number
  isArchived: boolean
}
