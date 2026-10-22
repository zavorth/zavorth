import type { CheckpointRollbackService, RollbackResult } from '@/domain/session'

export interface RollbackCheckpointCommand {
  readonly sessionId: string
  readonly checkpointId?: string
  readonly turnIndex?: number
}

export class RollbackSessionCheckpointUseCase {
  constructor(private readonly rollbackService: CheckpointRollbackService) {}

  execute(command: RollbackCheckpointCommand): RollbackResult {
    if (command.checkpointId) {
      return this.rollbackService.calculateRollback(command.sessionId, command.checkpointId)
    }

    if (command.turnIndex !== undefined) {
      return this.rollbackService.rollbackToTurnIndex(command.sessionId, command.turnIndex)
    }

    throw new Error('Either checkpointId or turnIndex must be specified for rollback.')
  }
}
