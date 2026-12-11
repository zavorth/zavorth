import type { RuntimeFailureClass } from '../../../../contracts/runtime/model/RuntimeFailureTaxonomy.js';

/** Vendor-neutral failure category. Surfaces use this to act (retry, failover, abort) without parsing provider text. */
export type ProviderFailureCategory =
  | 'rate_limit'
  | 'auth'
  | 'quota'
  | 'model_not_found'
  | 'overloaded'
  | 'timeout'
  | 'network'
  | 'invalid_request'
  | 'content_policy'
  | 'unknown';

/**
 * Convergence map from the provider failure taxonomy onto the canonical
 * runtime failure classes (hardening phase U1). Every adapter category maps
 * to exactly one `{ class, code }` presentation taxon, so provider-classified
 * errors and runtime-classified errors explain themselves identically:
 * quota → rate_limited/quota_exhausted, content_policy → invalid_request/content_policy,
 * overloaded → provider_unavailable/overloaded, timeout → network/timeout,
 * auth → authentication/auth, rate_limit → rate_limited/rate_limit,
 * model_not_found → not_found/model_not_found, network → network/network,
 * invalid_request → invalid_request/invalid_request, unknown → unknown/unknown.
 */
export const PROVIDER_FAILURE_TAXON_MAP: Readonly<
  Record<ProviderFailureCategory, { class: RuntimeFailureClass; code: string }>
> = {
  rate_limit: { class: 'rate_limited', code: 'rate_limit' },
  auth: { class: 'authentication', code: 'auth' },
  quota: { class: 'rate_limited', code: 'quota_exhausted' },
  model_not_found: { class: 'not_found', code: 'model_not_found' },
  overloaded: { class: 'provider_unavailable', code: 'overloaded' },
  timeout: { class: 'network', code: 'timeout' },
  network: { class: 'network', code: 'network' },
  invalid_request: { class: 'invalid_request', code: 'invalid_request' },
  content_policy: { class: 'invalid_request', code: 'content_policy' },
  unknown: { class: 'unknown', code: 'unknown' },
};

export const PROVIDER_FAILURE_CATEGORIES: readonly ProviderFailureCategory[] = [
  'rate_limit',
  'auth',
  'quota',
  'model_not_found',
  'overloaded',
  'timeout',
  'network',
  'invalid_request',
  'content_policy',
  'unknown',
];

/** Structured facts attached to a provider error. Adapters may refine these via ProtocolAdapter.classifyError. */
export interface ProviderErrorDetails {
  readonly statusCode?: number;
  readonly errorCode?: string;
  readonly retryAfterMs?: number;
  readonly category?: ProviderFailureCategory;
  readonly retryable?: boolean;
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

/** Generic status-mapping fallback used when an adapter has no vendor-specific classifier. */
export function classifyFailureByStatus(
  statusCode: number | undefined,
  message?: string,
): { category: ProviderFailureCategory; retryable: boolean } {
  const text = message?.toLowerCase() ?? '';
  if (statusCode === 429 || /rate.?limit|too many requests|resource_exhausted/.test(text)) {
    const quota = /insufficient_quota|quota|billing/.test(text);
    return quota ? { category: 'quota', retryable: false } : { category: 'rate_limit', retryable: true };
  }
  if (statusCode === 401 || statusCode === 403 || /unauthorized|forbidden|invalid api key|unauthenticated/.test(text)) {
    return { category: 'auth', retryable: false };
  }
  if (statusCode === 404 || (/not found/.test(text) && /model/.test(text))) {
    return { category: 'model_not_found', retryable: false };
  }
  if (statusCode === 400 || statusCode === 422 || /invalid_|bad request/.test(text)) {
    return { category: 'invalid_request', retryable: false };
  }
  if (statusCode === 408 || /timeout|timed out|deadline/.test(text)) {
    return { category: 'timeout', retryable: true };
  }
  if (statusCode !== undefined && statusCode >= 500) {
    return { category: 'overloaded', retryable: true };
  }
  if (/econnrefused|enotfound|econnreset|network|fetch failed/.test(text)) {
    return { category: 'network', retryable: true };
  }
  if (/content_filter|content_policy|safety|blocked/.test(text)) {
    return { category: 'content_policy', retryable: false };
  }
  return { category: 'unknown', retryable: statusCode === undefined };
}

const MIN_MASKABLE_SECRET_LENGTH = 8;
const SECRET_MASK = '***';
const KEY_LIKE_PATTERN = /\b(sk-[A-Za-z0-9_-]{8,}|sk-ant-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{8,}|xox[bap]-[A-Za-z0-9-]{8,}|ya29\.[A-Za-z0-9_.-]{8,}|[A-Za-z0-9+/]{40,}={0,2})\b/g;

function maskSecret(secret: string): string {
  return secret.length > MIN_MASKABLE_SECRET_LENGTH ? `${secret.slice(0, 3)}${SECRET_MASK}` : SECRET_MASK;
}

/**
 * Redacts known credentials from a message before it can reach logs or surfaces.
 * Security invariant — every error crossing the provider boundary passes through this.
 */
export function redactProviderSecrets(text: string, candidates: readonly string[]): string {
  let result = text;
  for (const candidate of candidates) {
    if (candidate && candidate.length >= 4 && result.includes(candidate)) {
      result = result.split(candidate).join(maskSecret(candidate));
    }
  }
  return result.replace(KEY_LIKE_PATTERN, (match) => maskSecret(match));
}

function errorMessage(error: unknown): string | undefined {
  return error instanceof Error ? error.message : undefined;
}

/** Attaches structured details to an error in place and returns it. Missing category/retryable defaults are derived. */
export function withProviderErrorDetails(error: Error, details: ProviderErrorDetails): Error {
  const target = error as Error & {
    statusCode?: number;
    status?: number;
    code?: string;
    retryAfterMs?: number;
    category?: ProviderFailureCategory;
    retryable?: boolean;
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
  const fallback = classifyFailureByStatus(
    details.statusCode ?? target.statusCode,
    errorMessage(error),
  );
  target.category = details.category ?? fallback.category;
  target.retryable = details.retryable ?? fallback.retryable;
  return error;
}

export function throwProviderHttpError(
  status: number,
  message: string,
  retryAfterHeader?: string | null,
  errorCode?: string,
): never {
  const retryAfterMs = parseRetryAfterMs(retryAfterHeader);
  throw withProviderErrorDetails(new Error(message), {
    statusCode: status,
    ...(errorCode !== undefined ? { errorCode } : {}),
    ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
  });
}
