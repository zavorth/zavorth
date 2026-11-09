import { describe, expect, it } from 'vitest'

import {
  CheckpointNotFoundError,
  CheckpointRollbackService,
  InvalidCheckpointIndexError
} from './CheckpointRollbackService'
import type { SessionCheckpoint } from './models'

describe('CheckpointRollbackService Domain Service', () => {
  const sessionId = 'session-alpha-1'

  const sampleCheckpoints: SessionCheckpoint[] = [
    {
      id: 'cp-0',
      sessionId,
      turnIndex: 0,
      turnId: 'turn-0',
      createdAt: 1000,
      summary: 'Initial query',
      messageIds: ['msg-0', 'msg-1']
    },
    {
      id: 'cp-1',
      sessionId,
      turnIndex: 1,
      turnId: 'turn-1',
      createdAt: 2000,
      summary: 'File read step',
      messageIds: ['msg-0', 'msg-1', 'msg-2', 'msg-3']
    },
    {
      id: 'cp-2',
      sessionId,
      turnIndex: 2,
      turnId: 'turn-2',
      createdAt: 3000,
      summary: 'Code modification attempt',
      messageIds: ['msg-0', 'msg-1', 'msg-2', 'msg-3', 'msg-4', 'msg-5']
    }
  ]

  it('registers checkpoints and returns them in descending chronological order', () => {
    const service = new CheckpointRollbackService()
    sampleCheckpoints.forEach(cp => service.registerCheckpoint(cp))

    const list = service.listCheckpoints(sessionId)
    expect(list).toHaveLength(3)
    expect(list[0].id).toBe('cp-2')
    expect(list[1].id).toBe('cp-1')
    expect(list[2].id).toBe('cp-0')
  })

  it('calculates rollback and prunes subsequent checkpoints', () => {
    const service = new CheckpointRollbackService()
    sampleCheckpoints.forEach(cp => service.registerCheckpoint(cp))

    const result = service.calculateRollback(sessionId, 'cp-1')
    expect(result.restoredCheckpoint.id).toBe('cp-1')
    expect(result.removedTurnCount).toBe(1)
    expect(result.survivingMessageIds).toEqual(['msg-0', 'msg-1', 'msg-2', 'msg-3'])

    const remaining = service.listCheckpoints(sessionId)
    expect(remaining).toHaveLength(2)
    expect(remaining.map(cp => cp.id)).toEqual(['cp-1', 'cp-0'])
  })

  it('rolls back to a target turn index', () => {
    const service = new CheckpointRollbackService()
    sampleCheckpoints.forEach(cp => service.registerCheckpoint(cp))

    const result = service.rollbackToTurnIndex(sessionId, 0)
    expect(result.restoredCheckpoint.id).toBe('cp-0')
    expect(result.removedTurnCount).toBe(2)
    expect(result.survivingMessageIds).toEqual(['msg-0', 'msg-1'])
  })

  it('throws CheckpointNotFoundError when an unknown checkpoint ID is targeted', () => {
    const service = new CheckpointRollbackService()
    expect(() => service.calculateRollback(sessionId, 'cp-nonexistent')).toThrow(
      CheckpointNotFoundError
    )
  })

  it('throws InvalidCheckpointIndexError when out of bounds turn index is targeted', () => {
    const service = new CheckpointRollbackService()
    expect(() => service.rollbackToTurnIndex(sessionId, -1)).toThrow(
      InvalidCheckpointIndexError
    )
  })

  it('builds an accurate snapshot aggregate', () => {
    const service = new CheckpointRollbackService()
    sampleCheckpoints.forEach(cp => service.registerCheckpoint(cp))

    const aggregate = service.getSnapshotAggregate(sessionId)
    expect(aggregate.sessionId).toBe(sessionId)
    expect(aggregate.activeTurnIndex).toBe(2)
    expect(aggregate.latestTurnId).toBe('turn-2')
    expect(aggregate.checkpoints).toHaveLength(3)
  })
})
