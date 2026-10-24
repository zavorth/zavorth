export function keyedTimeouts() {
  const activeTimers = new Map<string, ReturnType<typeof setTimeout>>()

  const cancel = (key: string): void => {
    const existing = activeTimers.get(key)
    if (existing !== undefined) {
      clearTimeout(existing)
      activeTimers.delete(key)
    }
  }

  const schedule = (key: string, delayMs: number, callback: () => void): void => {
    cancel(key)
    activeTimers.set(
      key,
      setTimeout(() => {
        activeTimers.delete(key)
        callback()
      }, delayMs)
    )
  }

  return { cancel, schedule }
}
