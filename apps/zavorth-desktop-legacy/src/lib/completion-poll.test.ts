import { afterEach, describe, expect, it, vi } from 'vitest'
import { startCompletionPoll } from './completion-poll'

function createPromiseResolver<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(handler => {
    resolve = handler
  })
  return { promise, resolve }
}

describe('startCompletionPoll Single-Flight Scheduler', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('maintains single-flight execution for slow providers and respects cadence after resolution', async () => {
    vi.useFakeTimers()
    const deferredOperation = createPromiseResolver<string>()
    const pollFn = vi.fn(() => deferredOperation.promise)
    const publishFn = vi.fn()

    const cancelPoll = startCompletionPoll({ delayMs: 2_000, poll: pollFn, publish: publishFn })
    await vi.advanceTimersByTimeAsync(20_000)
    expect(pollFn).toHaveBeenCalledTimes(1)

    deferredOperation.resolve('result-data')
    await Promise.resolve()
    expect(publishFn).toHaveBeenCalledWith('result-data')

    await vi.advanceTimersByTimeAsync(1_999)
    expect(pollFn).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1)
    expect(pollFn).toHaveBeenCalledTimes(2)

    cancelPoll()
  })

  it('disposal cleanly suppresses pending callbacks and clears scheduled timers', async () => {
    vi.useFakeTimers()
    const inFlightOp = createPromiseResolver<string>()
    const publishFn = vi.fn()

    const cancelPoll = startCompletionPoll({
      delayMs: 2_000,
      poll: () => inFlightOp.promise,
      publish: publishFn
    })

    await Promise.resolve()
    cancelPoll()

    inFlightOp.resolve('orphaned-value')
    await vi.advanceTimersByTimeAsync(0)

    expect(publishFn).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
