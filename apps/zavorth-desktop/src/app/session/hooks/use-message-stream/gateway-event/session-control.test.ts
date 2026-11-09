import { afterEach, describe, expect, it, vi } from 'vitest'

import { $sessionControlBySession, clearAllSessionControl, type SessionControlSnapshot } from '@/store/session-control'

import { handleControlEvent } from './session-control'
import type { GatewayEventContext } from './types'

const TEST_SNAPSHOT: SessionControlSnapshot = {
  goal: null,
  heartbeat: null,
  loop: null,
  revision: 'event-revision',
  updated_at: 1_700_000_100
}

function createEventContext(overrides: Partial<GatewayEventContext> = {}): GatewayEventContext {
  return {
    deps: {} as GatewayEventContext['deps'],
    event: { payload: { control: TEST_SNAPSHOT }, session_id: 'event-session', type: 'session.control.update' },
    explicitSid: 'event-session',
    fromActiveSource: () => true,
    isActiveEvent: true,
    occurredAt: 1_700_000_100,
    payload: { control: TEST_SNAPSHOT } as GatewayEventContext['payload'],
    scheduleConfigRefresh: vi.fn(),
    sessionId: 'routed-session',
    ...overrides
  }
}

describe('Session Control Gateway Event Coordinator', () => {
  afterEach(() => {
    clearAllSessionControl()
  })

  it('ignores non-control event types gracefully', () => {
    expect(handleControlEvent(createEventContext({ event: { type: 'message.complete' } }))).toBe(false)
  })

  it('updates routed session snapshot when valid event arrives', () => {
    expect(handleControlEvent(createEventContext())).toBe(true)

    expect($sessionControlBySession.get()).toMatchObject({
      'routed-session': { capability: 'supported', snapshot: { revision: 'event-revision' } }
    })
    expect($sessionControlBySession.get()['event-session']).toBeUndefined()
  })

  it('handles malformed control events without corrupting previous state', () => {
    handleControlEvent(createEventContext())
    const initialRecord = $sessionControlBySession.get()['routed-session']

    expect(
      handleControlEvent(
        createEventContext({
          payload: { control: { ...TEST_SNAPSHOT, updated_at: Number.POSITIVE_INFINITY } } as GatewayEventContext['payload']
        })
      )
    ).toBe(true)

    expect($sessionControlBySession.get()['routed-session']).toBe(initialRecord)
  })

  it('handles unscoped control event without initializing orphaned session state', () => {
    expect(handleControlEvent(createEventContext({ sessionId: null }))).toBe(true)
    expect($sessionControlBySession.get()).toEqual({})
  })
})
