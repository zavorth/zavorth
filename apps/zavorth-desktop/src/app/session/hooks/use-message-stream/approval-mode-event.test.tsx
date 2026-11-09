import { act, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { $approvalModes, approvalModeForProfile } from '@/store/approval-mode'
import { $activeGatewayProfile } from '@/store/profile'

import { type MessageStreamHarness, renderMessageStream } from './test-harness'

const TARGET_SESSION_ID = 'session-active'
let harness: MessageStreamHarness

function mountStreamHarness(): void {
  harness = renderMessageStream(TARGET_SESSION_ID)
}

describe('Session Message Stream: approval mode reconciliation', () => {
  beforeEach(() => {
    $approvalModes.set({})
    $activeGatewayProfile.set('work')
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('updates profile approval mode when event targets the active session', () => {
    mountStreamHarness()

    act(() =>
      harness.handleEvent({
        payload: { approval_mode: 'off' },
        profile: 'work',
        session_id: TARGET_SESSION_ID,
        type: 'session.info'
      })
    )

    expect(approvalModeForProfile('work')).toBe('off')
    expect(approvalModeForProfile('default')).toBe('smart')
  })

  it('ignores events originating from non-active sessions', () => {
    mountStreamHarness()

    act(() =>
      harness.handleEvent({
        payload: { approval_mode: 'off' },
        profile: 'work',
        session_id: 'session-stale',
        type: 'session.info'
      })
    )

    expect(approvalModeForProfile('work')).toBe('smart')
  })

  it('prevents attributing approval modes when source profile is omitted', () => {
    mountStreamHarness()
    $activeGatewayProfile.set('personal')

    act(() =>
      harness.handleEvent({
        payload: { approval_mode: 'off' },
        session_id: TARGET_SESSION_ID,
        type: 'session.info'
      })
    )

    expect(approvalModeForProfile('personal')).toBe('smart')
    expect(approvalModeForProfile('work')).toBe('smart')
  })
})
