/**
 * Bot Screen store/contract invariants.
 *
 * The epoch guard is the load-bearing rule: the lease epoch is monotonic on
 * the server, so a frame that arrives out of order (a reconnect replaying an
 * older lease, a late acquisition result after a newer release) must never
 * move the UI backwards. Plus fail-closed wire narrowing.
 */

import { beforeEach, describe, expect, test } from 'vitest'

import {
  frameCoordinatesFromClient,
  isScreenSocketMessage,
  isScreenStatusResult,
  SCREEN_CLOSE_BAD_TICKET,
  SCREEN_CLOSE_CONTROL_TAKEN
} from './bot-screen-types'

import {
  applyScreenFrame,
  applyScreenLease,
  applyScreenLeaseCommand,
  applyScreenStatus,
  clearScreenFrame,
  $botScreen,
  $canDrive,
  $screenUnavailable,
  resetBotScreen,
  setScreenError,
  setScreenPhase,
  setScreenViewerId
} from '@/store/bot-screen'

beforeEach(() => {
  resetBotScreen()
})

describe('bot screen wire narrowing (fail-closed)', () => {
  test('accepts every well-formed socket frame variant', () => {
    expect(
      isScreenSocketMessage({
        type: 'frame',
        sessionId: 's',
        jpegBase64: 'abc',
        width: 800,
        height: 600,
        ts: '2026-01-01T00:00:00.000Z'
      })
    ).toBe(true)

    expect (
      isScreenSocketMessage({
        type: 'lease',
        sessionId: 's',
        holder: 'human',
        epoch: 4,
        reason: null
      })
    ).toBe(true)

    expect(
      isScreenSocketMessage({
        type: 'status',
        sessionId: 's',
        available: true,
        streaming: true
      })
    ).toBe(true)

    expect(isScreenSocketMessage({ type: 'close', sessionId: 's', code: 'control-taken' })).toBe(true)
  })

  test('discards anything that does not match a known variant', () => {
    expect(isScreenSocketMessage(null)).toBe(false)
    expect(isScreenSocketMessage('frame')).toBe(false)
    expect(isScreenSocketMessage({})).toBe(false)
    expect(isScreenSocketMessage({ type: 'unknown', sessionId: 's' })).toBe(false)
    // Wrong field types — a partially-shaped frame must never be applied.
    expect(isScreenSocketMessage({ type: 'frame', sessionId: 's', jpegBase64: 'a', width: '800' })).toBe(false)
    expect(isScreenSocketMessage({ type: 'lease', sessionId: 's', holder: 'ghost', epoch: 1 })).toBe(false)
    expect(isScreenSocketMessage({ type: 'close', sessionId: 42 })).toBe(false)
  })

  test('narrows gateway screen.status payloads', () => {
    expect(
      isScreenStatusResult({ available: true, holder: 'human', epoch: 2, reason: null, streaming: true })
    ).toBe(true)
    expect(
      isScreenStatusResult({ available: false, holder: null, epoch: 0, reason: null, streaming: false })
    ).toBe(true)
    expect(isScreenStatusResult({ available: true })).toBe(false)
    expect(isScreenStatusResult({ available: true, holder: 'human', epoch: '2' })).toBe(false)
    expect(isScreenStatusResult(null)).toBe(false)
  })

  test('close codes are stable consumer-facing constants', () => {
    expect(SCREEN_CLOSE_CONTROL_TAKEN).toBe(4000)
    expect(SCREEN_CLOSE_BAD_TICKET).toBe(4010)
  })
})

describe('epoch guard', () => {
  test('an older lease transition never overwrites a newer one', () => {
    applyScreenLease('human', 7, 'operator took the wheel')
    expect($botScreen.get()).toMatchObject({ holder: 'human', epoch: 7, reason: 'operator took the wheel' })

    // A replayed, older lease must be a no-op.
    applyScreenLease('agent', 3, 'stale replay')
    expect($botScreen.get()).toMatchObject({ holder: 'human', epoch: 7, reason: 'operator took the wheel' })

    // A newer one lands.
    applyScreenLease('none', 8, null)
    expect($botScreen.get()).toMatchObject({ holder: 'none', epoch: 8 })
  })

  test('an equal epoch is applied (idempotent re-receipt, never regressed)', () => {
    applyScreenLease('agent', 5, null)
    applyScreenLease('human', 5, 'retry of the same transition')
    expect($botScreen.get()).toMatchObject({ holder: 'human', epoch: 5 })
  })

  test('a stale screen.status cannot move the holder backwards', () => {
    applyScreenLease('human', 12, 'desktop takeover')

    applyScreenStatus({
      available: true,
      holder: 'agent',
      epoch: 4,
      reason: null,
      streaming: true
    })

    expect($botScreen.get()).toMatchObject({ holder: 'human', epoch: 12 })
    // Availability is still fresh information and is merged in.
    expect($botScreen.get().available).toBe(true)
  })

  test('a fresh screen.status claims availability and phase', () => {
    applyScreenStatus({
      available: true,
      holder: 'none',
      epoch: 9,
      reason: null,
      streaming: true
    })

    const state = $botScreen.get()
    expect(state.available).toBe(true)
    expect(state.streaming).toBe(true)
    expect(state.phase).toBe('live')
  })

  test('a lease command result clears the in-flight flag and can rebind the viewer', () => {
    setScreenViewerId('viewer-1')
    setScreenPhase('live')

    applyScreenLeaseCommand('human', 6, { viewerId: 'viewer-2' })

    const state = $botScreen.get()
    expect(state.holder).toBe('human')
    expect(state.epoch).toBe(6)
    expect(state.viewerId).toBe('viewer-2')
    expect($canDrive.get()).toBe(true)
  })

  test('a lease command older than the store cannot rewrite the viewer binding', () => {
    setScreenViewerId('viewer-1')
    applyScreenLease('human', 20, null)

    applyScreenLeaseCommand('none', 4, { viewerId: 'late-viewer' })

    expect($botScreen.get()).toMatchObject({ holder: 'human', epoch: 20, viewerId: 'viewer-1' })
  })
})

describe('what the viewer is allowed to do', () => {
  test('driving requires a human holder AND a bound viewer AND a live socket', () => {
    // No viewer identity yet.
    applyScreenLease('human', 1, null)
    expect($canDrive.get()).toBe(false)

    setScreenViewerId('viewer-1')
    setScreenPhase('live')
    expect($canDrive.get()).toBe(true)

    // Agent back at the wheel — the viewer loses input immediately.
    applyScreenLease('agent', 2, 'agent resumed')
    expect($canDrive.get()).toBe(false)

    // Human regains it; the same viewer may drive again.
    applyScreenLease('human', 3, null)
    setScreenPhase('live')
    expect($canDrive.get()).toBe(true)
  })

  test('a taken-over socket is not a live socket even though a human holds', () => {
    setScreenViewerId('viewer-1')
    setScreenPhase('live')
    applyScreenLease('human', 2, null)
    setScreenPhase('taken-over')
    expect($canDrive.get()).toBe(false)
  })
})

describe('frames and availability', () => {
  test('a frame promotes the phase to live and records the coordinate space', () => {
    applyScreenFrame('data:image/jpeg;base64,AAAA', 1280, 720)
    const state = $botScreen.get()
    expect(state.frameDataUrl).toBe('data:image/jpeg;base64,AAAA')
    expect(state.frameWidth).toBe(1280)
    expect(state.frameHeight).toBe(720)
    expect(state.phase).toBe('live')
  })

  test('clearing the frame stops both the image and the stream flag', () => {
    applyScreenFrame('data:image/jpeg;base64,AAAA', 100, 100)
    applyScreenStatus({ available: true, holder: 'none', epoch: 1, reason: null, streaming: true })
    clearScreenFrame()
    expect($botScreen.get()).toMatchObject({ frameDataUrl: null, streaming: false })
  })

  test('unavailable means no session and not live', () => {
    applyScreenStatus({ available: false, holder: 'none', epoch: 0, reason: null, streaming: false })
    expect($screenUnavailable.get()).toBe(true)
  })
})

describe('errors and reset', () => {
  test('a transport error is visible but never blocks the store', () => {
    setScreenError('socket dropped')
    expect($botScreen.get().error).toBe('socket dropped')
    applyScreenFrame('data:image/jpeg;base64,AAAA', 10, 10)
    expect($botScreen.get().error).toBe('socket dropped')
  })

  test('reset hands back a pristine state (a re-home leaks nothing)', () => {
    setScreenViewerId('viewer-1')
    applyScreenLease('human', 30, 'operator')
    applyScreenFrame('data:image/jpeg;base64,AAAA', 10, 10)
    setScreenError('nope')

    resetBotScreen()

    expect($botScreen.get()).toMatchObject({
      available: false,
      holder: 'none',
      epoch: 0,
      frameDataUrl: null,
      viewerId: null,
      takingOver: false,
      error: null,
      phase: 'idle'
    })
  })
})

describe('frame coordinate mapping', () => {
  const rect = { left: 100, top: 40, width: 800, height: 640 }

  test('a wider pane scales a click down into the frame space', () => {
    // Frame is 1024 wide but the pane renders 800 CSS px wide (the server caps
    // the frame width). A click at the pane's centre must land at the frame's
    // centre, not at the raw CSS coordinates.
    const point = frameCoordinatesFromClient(
      100 + 400, // centre of the pane in client coordinates
      40 + 320,
      rect,
      1024,
      640
    )
    expect(point).toEqual({ x: 512, y: 320 })
  })

  test('a click at the pane origin maps to the frame origin', () => {
    expect(frameCoordinatesFromClient(100, 40, rect, 800, 640)).toEqual({ x: 0, y: 0 })
  })

  test('a click at the pane corner maps to the frame corner', () => {
    expect(frameCoordinatesFromClient(900, 680, rect, 800, 640)).toEqual({ x: 800, y: 640 })
  })

  test('a click outside the pane maps to a negative offset, never clamped', () => {
    // The pane does not clamp: a drag that leaves the element still reports
    // where the pointer is, and the browser itself decides what that means.
    // Pane origin is (100, 40); a click at (20, 10) is 80px left and 30px above
    // it, and at a 1:1 scale that is exactly the offset reported.
    const outside = frameCoordinatesFromClient(20, 10, rect, 800, 640)
    expect(outside).toEqual({ x: -80, y: -30 })
  })

  test('a degenerate space returns null instead of emitting NaN', () => {
    // No frame yet, or an element with no layout: nothing to map into.
    expect(frameCoordinatesFromClient(200, 100, rect, 0, 0)).toBeNull()
    expect(frameCoordinatesFromClient(200, 100, { left: 0, top: 0, width: 0, height: 0 }, 800, 640)).toBeNull()
    expect(frameCoordinatesFromClient(200, 100, rect, -5, 100)).toBeNull()
  })

  test('the result is always integral — the wire carries no fractional pixels', () => {
    const point = frameCoordinatesFromClient(137, 91, rect, 1000, 600)
    expect(point).not.toBeNull()
    expect(Number.isInteger(point?.x)).toBe(true)
    expect(Number.isInteger(point?.y)).toBe(true)
  })
})