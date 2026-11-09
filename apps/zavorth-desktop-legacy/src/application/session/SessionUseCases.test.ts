import { describe, expect, it } from 'vitest'

import {
  CheckpointRollbackService,
  ToolExecutionGate,
  type ToolApprovalRequest
} from '@/domain/session'
import {
  CreateSessionCheckpointUseCase,
  EvaluateToolPermissionUseCase,
  ResolveToolApprovalUseCase,
  RollbackSessionCheckpointUseCase
} from './index'

describe('Session Application Use Cases', () => {
  const sessionId = 'session-app-usecases'

  it('creates and rolls back checkpoints through application use cases', () => {
    const rollbackService = new CheckpointRollbackService()
    const createUseCase = new CreateSessionCheckpointUseCase(rollbackService)
    const rollbackUseCase = new RollbackSessionCheckpointUseCase(rollbackService)

    const cp0 = createUseCase.execute({
      sessionId,
      turnIndex: 0,
      turnId: 'turn-0',
      summary: 'Prompt 1',
      messageIds: ['m1', 'm2']
    })

    const cp1 = createUseCase.execute({
      sessionId,
      turnIndex: 1,
      turnId: 'turn-1',
      summary: 'Prompt 2',
      messageIds: ['m1', 'm2', 'm3', 'm4']
    })

    expect(rollbackService.listCheckpoints(sessionId)).toHaveLength(2)

    const result = rollbackUseCase.execute({
      sessionId,
      checkpointId: cp0.id
    })

    expect(result.restoredCheckpoint.id).toBe(cp0.id)
    expect(result.removedTurnCount).toBe(1)
    expect(result.survivingMessageIds).toEqual(['m1', 'm2'])
  })

  it('evaluates and resolves tool approvals through use cases', () => {
    const gate = new ToolExecutionGate()
    const evaluateUseCase = new EvaluateToolPermissionUseCase(gate)
    const resolveUseCase = new ResolveToolApprovalUseCase(gate)

    const request: ToolApprovalRequest = {
      id: 'req-perm-1',
      sessionId,
      toolName: 'execute_command',
      command: 'docker-compose up',
      description: 'Start services',
      args: {},
      requestedAt: Date.now(),
      allowPermanent: true
    }

    const evaluation1 = evaluateUseCase.execute(request, 'manual')
    expect(evaluation1.requiresApproval).toBe(true)

    const resolution = resolveUseCase.execute({
      request,
      decision: 'session'
    })
    expect(resolution.approved).toBe(true)

    const evaluation2 = evaluateUseCase.execute(request, 'manual')
    expect(evaluation2.requiresApproval).toBe(false)
  })
})
