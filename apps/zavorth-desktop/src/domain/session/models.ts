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

export type ToolApprovalDecision = 'once' | 'session' | 'always' | 'deny'

export type ToolApprovalMode = 'manual' | 'smart' | 'off'

export interface ToolApprovalRequest {
  readonly id: string
  readonly sessionId: string
  readonly toolName: string
  readonly command: string
  readonly description: string
  readonly args: Record<string, unknown>
  readonly requestedAt: number
  readonly allowPermanent: boolean
  readonly isDestructive?: boolean
  readonly diffPreview?: string
}

export interface SessionCheckpoint {
  readonly id: string
  readonly sessionId: string
  readonly turnIndex: number
  readonly turnId: string
  readonly createdAt: number
  readonly summary: string
  readonly messageIds: readonly string[]
  readonly filesModified?: readonly string[]
}

export interface RollbackResult {
  readonly restoredCheckpoint: SessionCheckpoint
  readonly removedTurnCount: number
  readonly survivingMessageIds: readonly string[]
}

export interface TurnSnapshotAggregate {
  readonly sessionId: string
  readonly checkpoints: readonly SessionCheckpoint[]
  readonly activeTurnIndex: number
  readonly latestTurnId: string
}
