import { describe, expect, it } from 'vitest'

import { routeSessionId, sessionRoute } from '../routes'

import { isRouteSessionMismatch } from './route-session-state'

describe('Route Session Mismatch Evaluator', () => {
  it('keeps the composer mounted when auto-compression rotates root to tip', () => {
    const sessions = [{ id: 'tip-2', _lineage_root_id: 'root-1' }]

    expect(isRouteSessionMismatch('root-1', 'tip-2', sessions)).toBe(false)
    expect(isRouteSessionMismatch('tip-2', 'root-1', sessions)).toBe(false)
  })

  it('still suppresses the previous chat while a genuinely different route loads', () => {
    const sessions = [{ id: 'selected', _lineage_root_id: null }]

    expect(isRouteSessionMismatch('next-session', 'selected', sessions)).toBe(true)
    expect(isRouteSessionMismatch('next-session', null, sessions)).toBe(true)
  })

  it('does not require a session row when the selected and routed ids already agree', () => {
    expect(isRouteSessionMismatch('same', 'same', [])).toBe(false)
    expect(isRouteSessionMismatch(null, 'same', [])).toBe(false)
  })

  it('keeps the same-session route visible while a context switch is in flight', () => {
    const sessions = [{ id: 'a', _lineage_root_id: null }]

    expect(
      isRouteSessionMismatch('a', 'a', sessions, {
        activeRuntimeId: 'r',
        contextSwitching: true,
        messagesEmpty: false,
        transcriptStoredSessionId: 'a'
      })
    ).toBe(false)
  })

  it('keeps only the routed chat whose active view owns an existing transcript during selection churn', () => {
    const targetSessionId = routeSessionId(sessionRoute('session-a'))

    const sessionEntities = [
      { id: 'session-a', _lineage_root_id: null },
      { id: 'session-b', _lineage_root_id: null }
    ]

    const activeContextState = {
      activeRuntimeId: 'runtime-a',
      contextSwitching: false,
      messagesEmpty: false,
      transcriptStoredSessionId: 'session-a'
    }

    expect(isRouteSessionMismatch(targetSessionId, null, sessionEntities, activeContextState)).toBe(false)
    expect(isRouteSessionMismatch(targetSessionId, 'session-b', sessionEntities, activeContextState)).toBe(false)

    expect(isRouteSessionMismatch('session-b', 'session-a', sessionEntities, activeContextState)).toBe(true)
    expect(
      isRouteSessionMismatch(targetSessionId, null, sessionEntities, { ...activeContextState, contextSwitching: true })
    ).toBe(true)
    expect(
      isRouteSessionMismatch(targetSessionId, null, sessionEntities, { ...activeContextState, messagesEmpty: true })
    ).toBe(true)
    expect(
      isRouteSessionMismatch(targetSessionId, null, sessionEntities, {
        ...activeContextState,
        activeRuntimeId: 'runtime-b',
        transcriptStoredSessionId: 'session-b'
      })
    ).toBe(true)
  })
})
