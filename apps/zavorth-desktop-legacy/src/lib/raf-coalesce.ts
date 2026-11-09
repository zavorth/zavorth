export interface FrameCoalescer<TValue> {
  push(value: TValue): void
  finish(): void
  cancel(): void
}

export function rafCoalesce<TValue>(
  commitUpdate: (value: TValue) => void
): { finish: () => void; push: (value: TValue) => void } {
  let pendingFrameId: number | null = null
  let queuedValue: TValue | null = null

  const flush = (): void => {
    pendingFrameId = null
    if (queuedValue !== null) {
      const valueToApply = queuedValue
      queuedValue = null
      commitUpdate(valueToApply)
    }
  }

  const push = (incoming: TValue): void => {
    queuedValue = incoming
    if (pendingFrameId === null) {
      pendingFrameId = requestAnimationFrame(flush)
    }
  }

  const finish = (): void => {
    if (pendingFrameId !== null) {
      cancelAnimationFrame(pendingFrameId)
      pendingFrameId = null
    }
    if (queuedValue !== null) {
      const lastValue = queuedValue
      queuedValue = null
      commitUpdate(lastValue)
    }
  }

  return {
    push,
    finish
  }
}
