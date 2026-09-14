/**
 * Canonical runtime failure taxonomy (Phase 1 of the runtime unification plan).
 *
 * Every provider/adapter error surfaced by the canonical runtime must be
 * classified into exactly one failure class. Retry and fallback policies
 * consume these classes — never raw provider error strings — so behavior is
 * identical across providers.
 */
import type { ProviderProtocol } from './ProviderProtocol.js';
import type { ResolvedModelRoute } from './ResolvedModelRoute.js';

export const RUNTIME_FAILURE_TAXONOMY_CONTRACT_VERSION =
  'runtime-failure-taxonomy/v1' as const;

export type RuntimeFailureClass =
  /** Authentication rejected (401, invalid api key). Never retried, never silently switched away from. */
  | 'authentication'
  /** Authorization denied (403). Never retried. */
  | 'authorization'
  /** Target model or endpoint does not exist (404, unknown model). Never retried. */
  | 'not_found'
  /** Rate limited or quota exhausted (429). Retry honoring Retry-After when present. */
  | 'rate_limited'
  /** Request payload rejected by the provider (400, schema/validation). Never retried. */
  | 'invalid_request'
  /** Provider-side transient failure (5xx, 529, overloaded). Retry with bounded backoff. */
  | 'provider_unavailable'
  /** Network/transport failure or timeout. Retry with bounded, abortable backoff. */
  | 'network'
  /** Response could not be parsed into the normalized contract. Not retried. */
  | 'malformed_response'
  /** Request was aborted by the caller. Not a failure of the provider. */
  | 'aborted'
  /** Anything not covered above; treated as non-retryable. */
  | 'unknown';

/** Whether a failure class may be retried at all. */
export function isRetryableFailureClass(failureClass: RuntimeFailureClass): boolean {
  return failureClass === 'rate_limited'
    || failureClass === 'provider_unavailable'
    || failureClass === 'network';
}

/** Whether a failure class may trigger an authorized provider fallback. */
export function isFallbackEligibleFailureClass(failureClass: RuntimeFailureClass): boolean {
  return failureClass === 'rate_limited'
    || failureClass === 'provider_unavailable'
    || failureClass === 'network'
    || failureClass === 'not_found';
}

/**
 * Classified runtime failure. `message` must already be sanitized: no
 * secrets, no raw prompt content.
 */
export type RuntimeModelFailure = {
  failureClass: RuntimeFailureClass;
  /** Sanitized human-readable message. */
  message: string;
  providerId: string;
  modelId: string;
  protocol: ProviderProtocol;
  /** HTTP status when the underlying transport reported one. */
  httpStatus?: number;
  /** Retry-After header value in milliseconds when the provider supplied one. */
  retryAfterMs?: number;
  /** Route the failure occurred on, when resolution completed before failing. */
  route?: ResolvedModelRoute;
  /** Underlying sanitized error cause, for diagnostics only. */
  cause?: unknown;
  contractVersion: typeof RUNTIME_FAILURE_TAXONOMY_CONTRACT_VERSION;
};

/** Discriminated error thrown by canonical runtime operations. */
export class RuntimeModelFailureError extends Error {
  public readonly failure: RuntimeModelFailure;

  constructor(failure: RuntimeModelFailure) {
    super(failure.message);
    this.name = 'RuntimeModelFailureError';
    this.failure = failure;
  }
}
