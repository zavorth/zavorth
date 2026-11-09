import { afterEach, describe, expect, it } from 'vitest'
import { $subagentsBySession, reconcileSubagentSnapshot, upsertSubagent } from './subagents'

describe('SubagentSnapshotReconciliation', () => {
  afterEach(() => {
    $subagentsBySession.set({})
  })

  it('hydrates historical tool execution without falsely marking active state and preserves stream across refreshes', () => {
    const workerChildRecord = {
      subagent_id: 'worker-node-1',
      goal: 'Autonomous Code Analysis',
      status: 'running',
      started_at: 1001,
      last_tool: 'read_file'
    }

    reconcileSubagentSnapshot('session-owner', [workerChildRecord])
    const initialSessionWorkers = $subagentsBySession.get()['session-owner']

    expect(initialSessionWorkers).toBeDefined()
    expect(initialSessionWorkers![0]?.stream).toMatchObject([{ kind: 'tool', text: 'Read File' }])
    expect(initialSessionWorkers![0]?.currentTool).toBeUndefined()
    expect(initialSessionWorkers![0]?.startedAt).toBe(workerChildRecord.started_at * 1000)

    reconcileSubagentSnapshot('session-owner', [workerChildRecord])
    expect($subagentsBySession.get()['session-owner']).toBe(initialSessionWorkers)

    upsertSubagent('session-other', { subagent_id: 'worker-node-1', goal: 'Isolated Context Goal' })
    const otherSessionWorkers = $subagentsBySession.get()['session-other']

    upsertSubagent('session-owner', { subagent_id: 'worker-node-1', text: 'Streaming incremental progress' }, false, 'subagent.progress')
    const activeStream = $subagentsBySession.get()['session-owner']![0]?.stream

    reconcileSubagentSnapshot('session-owner', [workerChildRecord])
    expect($subagentsBySession.get()['session-owner']![0]?.stream).toBe(activeStream)

    reconcileSubagentSnapshot('session-owner', [])
    expect($subagentsBySession.get()['session-owner']).toEqual([])
    expect($subagentsBySession.get()['session-other']).toBe(otherSessionWorkers)
  })
})
