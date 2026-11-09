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

export interface SessionCheckpoint {
  id: string
  sessionId: string
  turnIndex: number
  turnId: string
  createdAt: number
  summary?: string
  messageIds: string[]
  filesModified?: string[]
}

export interface RollbackResult {
  restoredCheckpoint: SessionCheckpoint
  removedTurnCount: number
  survivingMessageIds: string[]
}

export interface TurnSnapshotAggregate {
  sessionId: string
  checkpoints: SessionCheckpoint[]
  activeTurnIndex: number
  latestTurnId: string
}

export type ToolApprovalMode = 'smart' | 'always' | 'never' | 'manual' | 'off'
export type ToolApprovalDecision = 'allow' | 'deny' | 'session' | 'always' | 'once'

export interface ToolApprovalRequest {
  id: string
  sessionId: string
  toolName: string
  command: string
  description?: string
  args?: Record<string, unknown>
  diffPreview?: string
  requestedAt: number
  allowPermanent?: boolean
  isDestructive?: boolean
}
