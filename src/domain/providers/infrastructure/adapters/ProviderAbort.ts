import type { ProviderChatOptions } from '../../domain/ports/ILanguageModelProvider.js';

export function buildProviderRequestOptions(options?: ProviderChatOptions): Record<string, unknown> | undefined {
  return options?.signal ? { signal: options.signal } : undefined;
}

const RATE_LIMIT_RETRY_CAP_MS = 60_000;

function readRetryAfterMs(error: unknown): number | null {
  const headers = (error as { headers?: unknown; response?: { headers?: unknown } })?.headers
    ?? (error as { response?: { headers?: unknown } })?.response?.headers;
  if (!headers) return null;
  const rawValue = typeof (headers as { get?: unknown }).get === 'function'
    ? (headers as { get: (name: string) => string | null }).get('retry-after')
    : (headers as Record<string, unknown>)['retry-after'];
  const raw = String(rawValue ?? '').trim();
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(RATE_LIMIT_RETRY_CAP_MS, Math.round(seconds * 1000));
  }
  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    return Math.min(RATE_LIMIT_RETRY_CAP_MS, Math.max(0, dateMs - Date.now()));
  }
  return null;
}

const RATE_LIMIT_MIN_WAIT_MS = 10_000;

/** Wait mandated by a 429/503 response, or null when the error is not rate limiting. */
export function resolveRateLimitDelayMs(error: unknown, attempt: number): number | null {
  const status = (error as { status?: unknown })?.status;
  if (status !== 429 && status !== 503) return null;
  const retryAfterMs = readRetryAfterMs(error);
  if (retryAfterMs !== null) {
    // Providers often advertise a few seconds while their quota window is a
    // full minute; retrying inside that window only burns more quota.
    return Math.min(RATE_LIMIT_RETRY_CAP_MS, Math.max(RATE_LIMIT_MIN_WAIT_MS, retryAfterMs));
  }
  return Math.min(RATE_LIMIT_RETRY_CAP_MS, 30_000 * 2 ** Math.max(0, attempt));
}

export function abortableDelay(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function isProviderAbortError(error: unknown, signal?: AbortSignal | null): boolean {
  if (signal?.aborted) {
    return true;
  }
  if (!error || typeof error !== 'object') {
    return false;
  }
  const record = error as { name?: unknown; code?: unknown; message?: unknown };
  const name = String(record.name || '');
  const code = String(record.code || '');
  const message = String(record.message || '');
  return name === 'AbortError'
    || code === 'ABORT_ERR'
    || /\baborted\b|\baborterror\b/i.test(message);
}
