import { describe, expect, it, vi } from 'vitest'
import { withTimeout } from './with-timeout'

describe('withTimeout Promise Guard', () => {
  it('propagates onTimeout callback error rather than leaking unhandled timer exceptions', async () => {
    vi.useFakeTimers()

    try {
      const explicitError = new Error('abort callback failed')

      const guardedPromise = withTimeout(
        new Promise<never>(() => undefined),
        10,
        'work timed out',
        () => {
          throw explicitError
        }
      )

      const rejectionAssertion = expect(guardedPromise).rejects.toBe(explicitError)

      await vi.advanceTimersByTimeAsync(10)
      await rejectionAssertion
    } finally {
      vi.useRealTimers()
    }
  })
})
