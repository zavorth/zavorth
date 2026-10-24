/**
 * Zavorth Frame Coalescing Scheduler.
 * Batches rapid event streams (e.g. mouse drag, window resize) into a single execution per animation frame.
 */

export interface RafScheduler<T> {
  push: (value: T) => void
  finish: () => void
}

export function rafCoalesce<T>(consumer: (payload: T) => void): RafScheduler<T> {
  let pendingFrameId: number | null = null
  let pendingValue: T | null = null

  const handleFrameTick = (): void => {
    pendingFrameId = null
    if (pendingValue !== null) {
      consumer(pendingValue)
    }
  }

  return {
    push(latestValue: T): void {
      pendingValue = latestValue
      if (pendingFrameId === null) {
        pendingFrameId = requestAnimationFrame(handleFrameTick)
      }
    },
    finish(): void {
      if (pendingFrameId !== null) {
        cancelAnimationFrame(pendingFrameId)
        pendingFrameId = null
      }
      if (pendingValue !== null) {
        consumer(pendingValue)
      }
    }
  }
}
