import type { CheckpointRollbackService, SessionCheckpoint } from '@/domain/session'

export interface CreateCheckpointCommand {
  readonly sessionId: string
  readonly turnIndex: number
  readonly turnId: string
  readonly summary: string
  readonly messageIds: readonly string[]
  readonly filesModified?: readonly string[]
}

export class CreateSessionCheckpointUseCase {
  constructor(private readonly rollbackService: CheckpointRollbackService) {}

  execute(command: CreateCheckpointCommand): SessionCheckpoint {
    const checkpoint: SessionCheckpoint = {
      id: `cp-${command.sessionId}-${command.turnIndex}-${Date.now()}`,
      sessionId: command.sessionId,
      turnIndex: command.turnIndex,
      turnId: command.turnId,
      createdAt: Date.now(),
      summary: command.summary,
      messageIds: [...command.messageIds],
      filesModified: command.filesModified ? [...command.filesModified] : undefined
    }

    this.rollbackService.registerCheckpoint(checkpoint)
    return checkpoint
  }
}
