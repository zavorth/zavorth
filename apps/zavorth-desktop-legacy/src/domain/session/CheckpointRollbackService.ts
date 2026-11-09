import type { RollbackResult, SessionCheckpoint, TurnSnapshotAggregate } from './models'

export class CheckpointNotFoundError extends Error {
  constructor(checkpointId: string) {
    super(`Checkpoint "${checkpointId}" was not found in the session ledger.`)
    this.name = 'CheckpointNotFoundError'
  }
}

export class InvalidCheckpointIndexError extends Error {
  constructor(index: number) {
    super(`Checkpoint turn index ${index} is invalid or out of bounds.`)
    this.name = 'InvalidCheckpointIndexError'
  }
}

export class CheckpointRollbackService {
  private readonly checkpointsBySession = new Map<string, SessionCheckpoint[]>()

  registerCheckpoint(checkpoint: SessionCheckpoint): void {
    const list = this.checkpointsBySession.get(checkpoint.sessionId) ?? []
    const updated = [...list.filter(item => item.id !== checkpoint.id), checkpoint].sort(
      (a, b) => a.turnIndex - b.turnIndex
    )
    this.checkpointsBySession.set(checkpoint.sessionId, updated)
  }

  listCheckpoints(sessionId: string): readonly SessionCheckpoint[] {
    const list = this.checkpointsBySession.get(sessionId) ?? []
    return [...list].sort((a, b) => b.turnIndex - a.turnIndex)
  }

  getCheckpointById(sessionId: string, checkpointId: string): SessionCheckpoint | undefined {
    const list = this.checkpointsBySession.get(sessionId) ?? []
    return list.find(cp => cp.id === checkpointId)
  }

  calculateRollback(sessionId: string, targetCheckpointId: string): RollbackResult {
    const list = this.checkpointsBySession.get(sessionId) ?? []
    const target = list.find(cp => cp.id === targetCheckpointId)

    if (!target) {
      throw new CheckpointNotFoundError(targetCheckpointId)
    }

    if (target.turnIndex < 0) {
      throw new InvalidCheckpointIndexError(target.turnIndex)
    }

    const surviving = list.filter(cp => cp.turnIndex <= target.turnIndex)
    const removedCount = list.length - surviving.length

    this.checkpointsBySession.set(sessionId, surviving)

    return {
      restoredCheckpoint: target,
      removedTurnCount: removedCount,
      survivingMessageIds: target.messageIds
    }
  }

  rollbackToTurnIndex(sessionId: string, targetTurnIndex: number): RollbackResult {
    if (targetTurnIndex < 0) {
      throw new InvalidCheckpointIndexError(targetTurnIndex)
    }

    const list = this.checkpointsBySession.get(sessionId) ?? []
    const candidates = list
      .filter(cp => cp.turnIndex <= targetTurnIndex)
      .sort((a, b) => b.turnIndex - a.turnIndex)

    if (candidates.length === 0) {
      throw new InvalidCheckpointIndexError(targetTurnIndex)
    }

    const target = candidates[0]
    return this.calculateRollback(sessionId, target.id)
  }

  getSnapshotAggregate(sessionId: string): TurnSnapshotAggregate {
    const list = this.checkpointsBySession.get(sessionId) ?? []
    const latest = list[list.length - 1]

    return {
      sessionId,
      checkpoints: list,
      activeTurnIndex: latest ? latest.turnIndex : 0,
      latestTurnId: latest ? latest.turnId : ''
    }
  }

  clearSession(sessionId: string): void {
    this.checkpointsBySession.delete(sessionId)
  }
}
