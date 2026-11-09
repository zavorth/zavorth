import { describe, expect, it, vi } from 'vitest'

import type { ApprovalRequest } from '@/store/prompts'

import { hudQuickActions, type HudQuickActionAdapters } from './quick-actions'

const approval = (overrides: Partial<ApprovalRequest> = {}): ApprovalRequest =>
  ({
    command: 'rm -rf /tmp/scratch',
    description: 'dangerous command',
    requestId: 'queue-1',
    sessionId: 'runtime-1',
    ...overrides
  }) as ApprovalRequest

type AdapterState = {
  approval?: ApprovalRequest | null
  live?: boolean
  muted?: boolean
  parked?: boolean
}

/** Adapters recording every call, seeded from `state`. */
function buildAdapters(state: AdapterState = {}): HudQuickActionAdapters {
  return {
    isTurnLive: vi.fn(() => state.live ?? false),
    isTurnParked: vi.fn(() => state.parked ?? false),
    pendingApproval: vi.fn(() => state.approval ?? null),
    isMuted: vi.fn(() => state.muted ?? false),
    focusComposer: vi.fn(),
    approvePending: vi.fn(async () => undefined),
    interruptTurn: vi.fn(async () => undefined),
    toggleMute: vi.fn(async () => undefined)
  }
}

const byId = (adapters: HudQuickActionAdapters, id: string) =>
  hudQuickActions(adapters).find(action => action.id === id)!

describe('hudQuickActions — enabled/disabled logic', () => {
  it('steers only while a live, unparked turn runs', () => {
    const live = byId(buildAdapters({ live: true }), 'steer')
    expect(live.enabled()).toBe(true)
    expect(live.reasonIfDisabled).toBe('idleTurn')

    const idle = byId(buildAdapters(), 'steer')
    expect(idle.enabled()).toBe(false)
    expect(idle.reasonIfDisabled).toBe('idleTurn')

    // A parked turn (approval/sudo/secret) swallows typed text into the queue,
    // so the steer affordance must not point at the composer.
    const parked = byId(buildAdapters({ live: true, parked: true }), 'steer')
    expect(parked.enabled()).toBe(false)
    expect(parked.reasonIfDisabled).toBe('turnParked')
  })

  it('approves only while an approval is pending', () => {
    const pending = byId(buildAdapters({ approval: approval() }), 'approve')
    expect(pending.enabled()).toBe(true)
    expect(pending.reasonIfDisabled).toBe('nothingToApprove')

    const none = byId(buildAdapters({ approval: null }), 'approve')
    expect(none.enabled()).toBe(false)
    expect(none.reasonIfDisabled).toBe('nothingToApprove')
  })

  it('pauses only while a turn is live', () => {
    expect(byId(buildAdapters({ live: true }), 'pause').enabled()).toBe(true)
    expect(byId(buildAdapters(), 'pause').enabled()).toBe(false)
    expect(byId(buildAdapters(), 'pause').reasonIfDisabled).toBe('idleTurn')
  })

  it('rewind is honestly disabled with a reason — no targetless rewind exists', () => {
    for (const state of [{}, { live: true }, { live: true, approval: approval() }]) {
      const rewind = byId(buildAdapters(state), 'rewind')

      expect(rewind.enabled()).toBe(false)
      expect(rewind.reasonIfDisabled).toBe('rewindUnavailable')
    }
  })

  it("rewind's guarded run() resolves without touching any adapter", async () => {
    const adapters = buildAdapters({ live: true })

    await expect(byId(adapters, 'rewind').run()).resolves.toBeUndefined()

    expect(adapters.focusComposer).not.toHaveBeenCalled()
    expect(adapters.approvePending).not.toHaveBeenCalled()
    expect(adapters.interruptTurn).not.toHaveBeenCalled()
    expect(adapters.toggleMute).not.toHaveBeenCalled()
  })

  it('mute is always actionable and flips its label with the state', () => {
    const unmuted = byId(buildAdapters({ muted: false }), 'mute')
    expect(unmuted.enabled()).toBe(true)
    expect(unmuted.labelKey).toBe('mute')
    expect(unmuted.reasonIfDisabled).toBeNull()

    const muted = byId(buildAdapters({ muted: true }), 'mute')
    expect(muted.enabled()).toBe(true)
    expect(muted.labelKey).toBe('unmute')
  })

  it('exposes the five quick actions in a stable order', () => {
    const ids = hudQuickActions(buildAdapters()).map(action => action.id)

    expect(ids).toEqual(['steer', 'approve', 'pause', 'rewind', 'mute'])
  })
})

describe('hudQuickActions — run() delegation', () => {
  it('steer parks the caret in the composer', async () => {
    const adapters = buildAdapters({ live: true })

    await byId(adapters, 'steer').run()

    expect(adapters.focusComposer).toHaveBeenCalledOnce()
    expect(adapters.interruptTurn).not.toHaveBeenCalled()
  })

  it('approve answers the captured pending request', async () => {
    const request = approval({ requestId: 'queue-9' })
    const adapters = buildAdapters({ approval: request })

    await byId(adapters, 'approve').run()

    expect(adapters.approvePending).toHaveBeenCalledExactlyOnceWith(request)
  })

  it('approve is a no-op when the request vanished between build and click', async () => {
    const adapters = buildAdapters({ approval: null })

    await byId(adapters, 'approve').run()

    expect(adapters.approvePending).not.toHaveBeenCalled()
  })

  it('pause interrupts the live turn', async () => {
    const adapters = buildAdapters({ live: true })

    await byId(adapters, 'pause').run()

    expect(adapters.interruptTurn).toHaveBeenCalledOnce()
  })

  it('mute delegates to the voice toggle', async () => {
    const adapters = buildAdapters({ muted: false })

    await byId(adapters, 'mute').run()

    expect(adapters.toggleMute).toHaveBeenCalledOnce()
  })
})
