export interface CompletionPollConfig<TData> {
  delayMs: number
  poll: () => Promise<TData>
  publish: (data: TData) => void
}

export function startCompletionPoll<TData>({
  delayMs,
  poll,
  publish
}: CompletionPollConfig<TData>): () => void {
  let isTerminated = false
  let timerId: number | undefined

  async function executePollCycle(): Promise<void> {
    try {
      const result = await poll()
      if (!isTerminated) {
        publish(result)
      }
    } catch {
      // Retain previous state upon transient poll failure
    }

    if (!isTerminated) {
      timerId = window.setTimeout(() => void executePollCycle(), Math.max(0, delayMs))
    }
  }

  void executePollCycle()

  return () => {
    isTerminated = true
    if (timerId !== undefined) {
      window.clearTimeout(timerId)
    }
  }
}
