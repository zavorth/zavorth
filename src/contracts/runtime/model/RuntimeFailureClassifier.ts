/**
 * Failure classification for the canonical runtime failure taxonomy
 * (Phase 1 of the runtime unification plan).
 *
 * Classifies raw provider errors into `RuntimeFailureClass` values. This is
 * the only place error strings are inspected; retry/fallback policies consume
 * the resulting class, never raw messages.
 */
import { redactSensitiveText } from '../../../security/SensitiveDataGuard.js';
import type { ProviderProtocol } from './ProviderProtocol.js';
import type { ResolvedModelRoute } from './ResolvedModelRoute.js';
import type { RuntimeFailureClass, RuntimeModelFailure } from './RuntimeFailureTaxonomy.js';

export type FailureClassificationInput = {
  error: unknown;
  providerId: string;
  modelId: string | null;
  protocol: ProviderProtocol;
  route?: ResolvedModelRoute;
};

function extractHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const record = error as { status?: unknown; statusCode?: unknown; code?: unknown };
  const candidates = [record.status, record.statusCode, record.code];
  for (const candidate of candidates) {
    const parsed = typeof candidate === 'number' ? candidate : Number(candidate);
    if (Number.isInteger(parsed) && parsed >= 400 && parsed < 600) {
      return parsed;
    }
  }
  return undefined;
}

function extractRetryAfterMs(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const record = error as { retryAfter?: unknown; retryAfterMs?: unknown };
  const raw = record.retryAfter ?? record.retryAfterMs;
  if (raw === undefined) {
    return undefined;
  }
  const parsed = typeof raw === 'number' ? raw : Number(String(raw).replace(/[^0-9]/g, ''));
  if (Number.isFinite(parsed) && parsed >= 0) {
    return Math.round(parsed);
  }
  return undefined;
}

function isAbortLike(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const record = error as { name?: unknown; code?: unknown; message?: unknown };
  return String(record.name || '') === 'AbortError'
    || String(record.code || '') === 'ABORT_ERR'
    || /\baborted?\b/i.test(String(record.message || ''));
}

function classifyByStatus(httpStatus: number): RuntimeFailureClass {
  if (httpStatus === 401) return 'authentication';
  if (httpStatus === 403) return 'authorization';
  if (httpStatus === 404) return 'not_found';
  if (httpStatus === 429) return 'rate_limited';
  if (httpStatus >= 500) return 'provider_unavailable';
  return 'invalid_request';
}

function classifyByMessage(message: string): RuntimeFailureClass {
  const text = message.toLowerCase();
  if (/\b401\b|api[_ ]?key|invalid[_ ]?api|unauthorized|authentication|auth failed|forbidden|permission denied/.test(text)) {
    return 'authentication';
  }
  if (/\b403\b/.test(text)) {
    return 'authorization';
  }
  if (/\b404\b|model[_ ]?not[_ ]?found|unknown[_ ]?model|does not exist|not[_ ]?found/.test(text)) {
    return 'not_found';
  }
  if (/\b429\b|rate[_ ]?limit|quota|resource[_ ]?exhausted|too many requests/.test(text)) {
    return 'rate_limited';
  }
  if (/\b400\b|invalid[_ ]?request|schema|json[_ ]?schema|context[_ ]?length|too many tokens|payload|malformed|unable to parse/.test(text)) {
    return 'invalid_request';
  }
  if (/\b(5\d\d)\b|overloaded|server error|service unavailable|capacity|529/.test(text)) {
    return 'provider_unavailable';
  }
  if (/timeout|timed out|econnreset|econnrefused|etimedout|enotfound|socket|network|dns/.test(text)) {
    return 'network';
  }
  return 'unknown';
}

/**
 * Classify a raw provider error into a canonical `RuntimeModelFailure`.
 * The returned message is sanitized — no secrets, no prompt content.
 */
export function classifyRuntimeFailure(input: FailureClassificationInput): RuntimeModelFailure {
  const httpStatus = extractHttpStatus(input.error);
  const rawMessage = input.error instanceof Error
    ? input.error.message
    : String((input.error as { message?: unknown } | null)?.message ?? input.error ?? 'unknown error');
  const sanitizedMessage = redactSensitiveText(rawMessage);

  let failureClass: RuntimeFailureClass;
  if (isAbortLike(input.error)) {
    failureClass = 'aborted';
  } else if (httpStatus !== undefined) {
    failureClass = classifyByStatus(httpStatus);
  } else {
    failureClass = classifyByMessage(rawMessage);
  }

  return {
    failureClass,
    message: sanitizedMessage,
    providerId: input.providerId,
    modelId: input.modelId || '',
    protocol: input.protocol,
    ...(httpStatus !== undefined ? { httpStatus } : {}),
    ...(failureClass === 'rate_limited' ? { retryAfterMs: extractRetryAfterMs(input.error) } : {}),
    ...(input.route ? { route: input.route } : {}),
    ...(input.error !== undefined ? { cause: input.error } : {}),
    contractVersion: 'runtime-failure-taxonomy/v1',
  };
}
