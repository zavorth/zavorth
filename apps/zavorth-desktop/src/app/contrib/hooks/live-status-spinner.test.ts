/**
 * Test suite: LiveStatusSpinner
 * Sovereign Zavorth Desktop Verification Contract
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { $selectedStoredSessionId, $unreadFinishedSessionIds } from '@/store/session'
import { $workingSessionIds, clearAllSessionStates } from '@/store/session-states'

import { rehydrateLiveSessionStatuses, resetLiveRuntimeTracking } from './use-background-sync'

describe('rehydrateLiveSessionStatuses — seeding a turn the renderer never saw start', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    $selectedStoredSessionId.set(null)
    $unreadFinishedSessionIds.set([])
    resetLiveRuntimeTracking()
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    clearAllSessionStates()
    resetLiveRuntimeTracking()
    $unreadFinishedSessionIds.set([])
  })

  it('displays the spinner for a turn that started with no stream events', () => {
    rehydrateLiveSessionStatuses({
      sessions: [{ id: 'runtime-cold', session_key: 'stored-cold', status: 'working' }]
    })

    expect($workingSessionIds.get()).toContain('stored-cold')
  })

  it('keeps the spinner across polls while the turn is still running', () => {
    rehydrateLiveSessionStatuses({
      sessions: [{ id: 'runtime-cold', session_key: 'stored-cold', status: 'working' }]
    })
    rehydrateLiveSessionStatuses({
      sessions: [{ id: 'runtime-cold', session_key: 'stored-cold', status: 'working' }]
    })

    expect($workingSessionIds.get()).toContain('stored-cold')
  })

  it('displays the spinner when a runtime id is recycled onto a new stored session', () => {
    rehydrateLiveSessionStatuses({
      sessions: [{ id: 'runtime-1', session_key: 'stored-old', status: 'working' }]
    })

    rehydrateLiveSessionStatuses({
      sessions: [{ id: 'runtime-1', session_key: 'stored-new', status: 'working' }]
    })

    expect($workingSessionIds.get()).toContain('stored-new')
    expect($workingSessionIds.get()).not.toContain('stored-old')
  })

  it('leaves a starting session idle — the agent build is not proof of a turn', () => {
    rehydrateLiveSessionStatuses({
      sessions: [{ id: 'runtime-boot', session_key: 'stored-boot', status: 'starting' }]
    })

    expect($workingSessionIds.get()).not.toContain('stored-boot')
  })
})
