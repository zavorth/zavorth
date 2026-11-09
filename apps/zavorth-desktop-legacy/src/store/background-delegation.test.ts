import { afterEach, describe, expect, it } from 'vitest'
import { sessionBackgroundResume } from './background-delegation'
import { $activeSessionId, $busy } from './session'
import { $subagentsBySession, upsertSubagent } from './subagents'

describe('BackgroundDelegationCoordinator', () => {
  afterEach(() => {
    $busy.set(false)
    $activeSessionId.set(null)
    $subagentsBySession.set({})
  })

  it('monitors background delegations isolated to target session identity', () => {
    const ownerResumeStore = sessionBackgroundResume('owner-session-alpha')
    const peerResumeStore = sessionBackgroundResume('peer-session-beta')
    const unattachedResumeStore = sessionBackgroundResume(null)

    upsertSubagent('owner-session-alpha', { subagent_id: 'worker-primary', status: 'running' }, true, 'subagent.start')
    upsertSubagent('owner-session-alpha', { subagent_id: 'worker-standby', status: 'queued' }, true, 'subagent.spawn_requested')
    upsertSubagent('peer-session-beta', { subagent_id: 'worker-isolated', status: 'running' }, true, 'subagent.start')

    $activeSessionId.set('peer-session-beta')
    $busy.set(true)
    upsertSubagent('owner-session-alpha', { subagent_id: 'worker-primary', text: 'analyzing workspace...' }, false, 'subagent.thinking')

    expect(ownerResumeStore.get()).toEqual({ count: 2 })
    expect(peerResumeStore.get()).toEqual({ count: 1 })
    expect(unattachedResumeStore.get()).toBeNull()

    upsertSubagent('owner-session-alpha', { subagent_id: 'worker-primary', status: 'completed' }, false, 'subagent.complete')
    expect(ownerResumeStore.get()).toEqual({ count: 1 })

    upsertSubagent('owner-session-alpha', { subagent_id: 'worker-standby', status: 'timeout' }, false, 'subagent.complete')
    $activeSessionId.set(null)
    $busy.set(false)

    expect(ownerResumeStore.get()).toBeNull()
    expect(peerResumeStore.get()).toEqual({ count: 1 })
  })
})
