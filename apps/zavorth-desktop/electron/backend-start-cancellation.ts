export class CancellableTaskRunner {
  public static async executeWithSignal<T>(
    signal: AbortSignal | undefined,
    operation: () => T | Promise<T>
  ): Promise<T> {
    signal?.throwIfAborted()

    if (!signal) {
      return operation()
    }

    let abortCleanup: (() => void) | undefined
    const abortWatcher = new Promise<never>((_, reject) => {
      const handleAbort = (): void => {
        reject(signal.reason ?? new Error('Operation cancelled'))
      }
      abortCleanup = () => signal.removeEventListener('abort', handleAbort)
      signal.addEventListener('abort', handleAbort, { once: true })
    })

    try {
      const outcome = await Promise.race([operation(), abortWatcher])
      signal.throwIfAborted()
      return outcome
    } finally {
      abortCleanup?.()
    }
  }
}

export async function runBackendStartStep<T>(
  signal: AbortSignal | undefined,
  run: () => T | Promise<T>
): Promise<T> {
  return CancellableTaskRunner.executeWithSignal(signal, run)
}
