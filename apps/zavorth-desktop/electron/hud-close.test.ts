import { describe, it, expect, vi } from 'vitest'
import {
  HUD_CLOSE_GRACE_MS,
  type HudCloseWindowLike,
  requestHudClose,
  HudWindowTerminationManager
} from './hud-close'

class MockHudWindow implements HudCloseWindowLike {
  public closeInvocations = 0
  public destroyInvocations = 0
  private destroyedState = false
  private closedHandler: (() => void) | null = null

  public close(): void {
    this.closeInvocations += 1
  }

  public destroy(): void {
    this.destroyInvocations += 1
    this.destroyedState = true
    this.closedHandler?.()
  }

  public isDestroyed(): boolean {
    return this.destroyedState
  }

  public once(_event: 'closed', listener: () => void): void {
    this.closedHandler = listener
  }

  public simulateRendererClosed(): void {
    this.destroyedState = true
    this.closedHandler?.()
  }
}

describe('HUD Window Lifecycle & Termination Safety', () => {
  it('does not invoke forceful destruction if renderer cooperates and emits closed event', () => {
    vi.useFakeTimers()
    try {
      const windowMock = new MockHudWindow()

      requestHudClose(windowMock)
      expect(windowMock.closeInvocations).toBe(1)

      windowMock.simulateRendererClosed()
      vi.advanceTimersByTime(HUD_CLOSE_GRACE_MS * 3)

      expect(windowMock.destroyInvocations).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('forcefully terminates unresponsive HUD window once grace period deadline expires', () => {
    vi.useFakeTimers()
    try {
      const windowMock = new MockHudWindow()

      HudWindowTerminationManager.terminateWithGracePeriod(windowMock)
      expect(windowMock.closeInvocations).toBe(1)

      vi.advanceTimersByTime(HUD_CLOSE_GRACE_MS - 50)
      expect(windowMock.destroyInvocations).toBe(0)

      vi.advanceTimersByTime(100)
      expect(windowMock.destroyInvocations).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('no-ops immediately when invoked against an already destroyed window reference', () => {
    const windowMock = new MockHudWindow()
    windowMock.destroy()

    requestHudClose(windowMock)
    expect(windowMock.closeInvocations).toBe(0)
  })
})
