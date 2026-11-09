import { describe, it, expect, vi } from 'vitest'
import { createSshTeardownTracker, SshTeardownSessionTracker } from './ssh-teardown'

function createDeferredPromise(): { promise: Promise<void>; resolve: () => void } {
  let resolver!: () => void
  const promise = new Promise<void>(done => {
    resolver = done
  })
  return { promise, resolve: resolver }
}

describe('SSH Remote Connection Teardown & Lifecycle Tracker', () => {
  it('waits for ongoing teardown operations even when routing records are detached', async () => {
    const exitBarrier = createDeferredPromise()
    const tracker = createSshTeardownTracker()
    const mockClose = vi.fn(async () => {})

    const trackedOperation = tracker.track({ close: mockClose }, () => exitBarrier.promise)
    let terminationCompleted = false

    const terminationPromise = tracker
      .finish([], async () => {})
      .then(() => {
        terminationCompleted = true
      })

    await Promise.resolve()
    expect(terminationCompleted).toBe(false)
    expect(tracker.hasPending()).toBe(true)

    exitBarrier.resolve()
    await Promise.all([trackedOperation, terminationPromise])
    expect(tracker.hasPending()).toBe(false)
  })

  it('bounds hung teardown actions and executes force cleanup after grace threshold', async () => {
    vi.useFakeTimers()
    try {
      const sessionTracker = new SshTeardownSessionTracker()
      const stubbornClose = vi.fn(() => new Promise<void>(() => {}))

      void sessionTracker.track({ close: stubbornClose }, () => new Promise<void>(() => {}))

      const mockForceCleanup = vi.fn(() => new Promise<void>(() => {}))
      const quitOperation = sessionTracker.finish([], mockForceCleanup, 20, 10)

      await vi.advanceTimersByTimeAsync(30)
      await quitOperation

      expect(stubbornClose).toHaveBeenCalledOnce()
      expect(mockForceCleanup).toHaveBeenCalledOnce()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
