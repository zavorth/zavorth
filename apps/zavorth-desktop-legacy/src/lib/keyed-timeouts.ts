export interface KeyedTimerController {
  cancel(key: string): boolean
  schedule(key: string, delayMs: number, action: () => void): void
  has(key: string): boolean
  dispose(): void
}

export function keyedTimeouts(): KeyedTimerController {
  const activeTimers = new Map<string, ReturnType<typeof setTimeout>>()

  const cancel = (key: string): boolean => {
    const handle = activeTimers.get(key)
    if (handle !== undefined) {
      clearTimeout(handle)
      activeTimers.delete(key)
      return true
    }
    return false
  }

  const schedule = (key: string, delayMs: number, action: () => void): void => {
    cancel(key)

    const handle = setTimeout(() => {
      activeTimers.delete(key)
      action()
    }, Math.max(0, delayMs))

    activeTimers.set(key, handle)
  }

  const has = (key: string): boolean => activeTimers.has(key)

  const dispose = (): void => {
    for (const handle of activeTimers.values()) {
      clearTimeout(handle)
    }
    activeTimers.clear()
  }

  return {
    cancel,
    schedule,
    has,
    dispose
  }
}
