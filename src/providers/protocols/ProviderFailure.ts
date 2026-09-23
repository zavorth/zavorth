export interface ProviderErrorDetails {
  readonly statusCode?: number;
  readonly errorCode?: string;
  readonly retryAfterMs?: number;
}

export function parseRetryAfterMs(value: string | null | undefined, nowMs = Date.now()): number | undefined {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - nowMs);
  }
  return undefined;
}

export function withProviderErrorDetails(error: Error, details: ProviderErrorDetails): Error {
  const target = error as Error & {
    statusCode?: number;
    status?: number;
    code?: string;
    retryAfterMs?: number;
  };
  if (details.statusCode !== undefined) {
    target.statusCode = details.statusCode;
    target.status = details.statusCode;
  }
  if (details.errorCode !== undefined) {
    target.code = details.errorCode;
  }
  if (details.retryAfterMs !== undefined) {
    target.retryAfterMs = details.retryAfterMs;
  }
  return error;
}

export function throwProviderHttpError(
  status: number,
  message: string,
  retryAfterHeader?: string | null,
  errorCode?: string,
): never {
  throw withProviderErrorDetails(new Error(message), {
    statusCode: status,
    ...(errorCode !== undefined ? { errorCode } : {}),
    ...(parseRetryAfterMs(retryAfterHeader) !== undefined
      ? { retryAfterMs: parseRetryAfterMs(retryAfterHeader) as number }
      : {}),
  });
}
