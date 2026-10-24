/**
 * Test suite: WorkingIdsStoredId
 * Sovereign Zavorth Desktop Verification Contract
 */
import { afterEach, describe, expect, it } from 'vitest'

import { createClientSessionState } from '@/lib/chat-runtime'
import { $workingSessionIds, clearAllSessionStates, publishSessionState } from '@/store/session-states'

describe('$workingSessionIds — a busy runtime with no stored id', () => {
  afterEach(() => {
    clearAllSessionStates()
  })

  it('displays a new chat as running under its runtime id before it is persisted', () => {
    publishSessionState('runtime-unmapped', { ...createClientSessionState(null), busy: true })

    expect($workingSessionIds.get()).toEqual(['runtime-unmapped'])
  })

  it('displays the spinner as soon as the stored id is known', () => {
    publishSessionState('runtime-mapped', { ...createClientSessionState('stored-x'), busy: true })

    expect($workingSessionIds.get()).toEqual(['stored-x'])
  })
})
