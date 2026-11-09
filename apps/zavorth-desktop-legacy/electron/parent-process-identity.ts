export interface ParentStartMarkerResolverOptions {
  load: () => Promise<string>
  onError?: (error: unknown) => void
}

/**
 * Build the cross-runtime marker for Electron's own process without spawning
 * an OS helper. Electron reports milliseconds since the Unix epoch, normalized
 * here to the shared `winms:` representation used by the ownership claim.
 */
export function electronProcessStartMarker(pid: number, ownPid: number, creationTime: unknown): string | null {
  if (pid !== ownPid || typeof creationTime !== 'number' || !Number.isFinite(creationTime)) {
    return null
  }

  const milliseconds = Math.trunc(creationTime)

  if (!Number.isSafeInteger(milliseconds) || milliseconds <= 0) {
    return null
  }

  return `winms:${milliseconds}`
}

/** Cache a successful parent marker while allowing a transient failure to retry. */
export function createParentStartMarkerResolver(options: ParentStartMarkerResolverOptions) {
  let cached: Promise<string> | null = null

  return async (): Promise<string | null> => {
    const attempt = cached ?? Promise.resolve().then(options.load)
    cached = attempt

    try {
      return await attempt
    } catch (error) {
      let shouldReport = false

      if (cached === attempt) {
        cached = null
        shouldReport = true
      }

      if (shouldReport) {
        try {
          options.onError?.(error)
        } catch {
          // Diagnostics must not turn an optional identity probe into a boot gate.
        }
      }

      return null
    }
  }
}

export function spawnTag(pid: number, startMarker: string | null): string {
  let createPart = '-'

  if (startMarker?.startsWith('winms:')) {
    const ms = Number(startMarker.slice('winms:'.length))

    if (Number.isFinite(ms) && ms > 0) {
      createPart = (ms / 1000).toFixed(3)
    }
  }

  return `v1:-:serve:${pid}:${createPart}`
}
