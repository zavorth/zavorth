/**
 * Abort handling, cancellation checking, and timing helpers for LLM runtime execution.
 */

export function isAbortError(error: unknown, signal?: AbortSignal | null): boolean {
  if (signal?.aborted) {
    return true;
  }
  if (!error || typeof error !== 'object') {
    return false;
  }
  const record = error as { name?: unknown; code?: unknown; message?: unknown };
  const message = String(record.message || '').toLowerCase();
  return (
    String(record.name || '') === 'AbortError' ||
    String(record.code || '') === 'ABORT_ERR' ||
    message.includes('aborted') ||
    message.includes('aborterror')
  );
}

export function toAbortError(error: unknown): Error {
  if (error instanceof Error && isAbortError(error)) {
    return error;
  }
  const abortError = new Error('LLM request aborted.');
  abortError.name = 'AbortError';
  if (error !== undefined) {
    (abortError as Error & { cause?: unknown }).cause = error;
  }
  return abortError;
}

export function throwIfAborted(signal?: AbortSignal | null): void {
  if (!signal?.aborted) {
    return;
  }
  throw toAbortError(signal.reason);
}

/** Bounded, abort-aware retry sleep: abort wins immediately over the backoff wait. */
export async function abortableDelay(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (ms <= 0) {
    throwIfAborted(signal);
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = (): void => {
      cleanup();
      reject(toAbortError(signal?.reason));
    };
    const cleanup = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    if (signal) {
      if (signal.aborted) {
        cleanup();
        reject(toAbortError(signal.reason));
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

export function normalizeUrl(url: string): string {
  const trimmed = String(url || '').trim().toLowerCase();
  let end = trimmed.length;
  while (end > 0 && trimmed[end - 1] === '/') {
    end--;
  }
  return trimmed.substring(0, end);
}
