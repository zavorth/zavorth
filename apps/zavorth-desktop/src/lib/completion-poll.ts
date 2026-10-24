interface CompletionPollOptions<T> {
  delayMs: number
  poll: () => Promise<T>
  publish: (value: T) => void
}

export function startCompletionPoll<T>({ delayMs, poll, publish }: CompletionPollOptions<T>): () => void {
  let isCancelled = false
  let pendingTimeoutId: number | undefined

  const executeCycle = async (): Promise<void> => {
    try {
      const data = await poll()
      if (!isCancelled) {
        publish(data)
      }
    } catch {
      // Retain existing state silently when upstream probe fails
    }

    if (!isCancelled) {
      pendingTimeoutId = window.setTimeout(() => {
        void executeCycle()
      }, delayMs)
    }
  }

  void executeCycle()

  return () => {
    isCancelled = true
    if (pendingTimeoutId !== undefined) {
      window.clearTimeout(pendingTimeoutId)
    }
  }
}
