/**
 * Canonical failure policy.
 *
 * The single decision point that turns a classified `RuntimeModelFailure` into
 * hot-path actions: whether a model attempt may be retried on the next model,
 * whether the request may move to the next provider, and what the next step
 * message should be. Retry/fallback logic reads the taxonomy classes — never
 * raw provider error strings — so behavior is identical across providers.
 *
 * Policy (plan §7.6):
 *  - retry only classes explicitly marked retryable;
 *  - 401/403 (authentication/authorization) never hop providers and are never
 *    retried;
 *  - 404 (not_found) may move to another provider that hosts the model;
 *  - 429 is retryable and carries `retryAfterMs` when the provider supplied it;
 *  - 5xx/network are transient: bounded retry/fallback, surfaced if exhausted.
 */

import {
  classifyRuntimeFailure,
  isFallbackEligibleFailureClass,
  isRetryableFailureClass,
  RUNTIME_FAILURE_TAXONOMY_CONTRACT_VERSION,
  RuntimeModelFailureError,
  type ProviderProtocol,
  type ResolvedModelRoute,
  type RuntimeFailureClass,
  type RuntimeModelFailure,
} from '../../../../contracts/runtime/model/index.js';

export type RuntimeFailureContext = {
  providerId: string;
  modelId: string | null;
  protocol: ProviderProtocol;
  route?: ResolvedModelRoute;
};

/** Bounded exponential backoff base for retryable model failures. */
const BASE_RETRY_DELAY_MS = 250;
/** Hard ceiling for any retry delay — retries must never wait unbounded. */
const MAX_RETRY_DELAY_MS = 8_000;

export type RuntimeAttemptDecision = {
  /** Try the next model on the same provider. */
  retryNextModel: boolean;
  /** Move to the next provider in the resolved stack. */
  switchProvider: boolean;
  /** Surface the failure to the caller instead of continuing. */
  surface: boolean;
};

export class RuntimeFailurePolicy {
  public classify(error: unknown, context: RuntimeFailureContext): RuntimeModelFailure {
    return classifyRuntimeFailure({
      error,
      providerId: context.providerId,
      modelId: context.modelId,
      protocol: context.protocol,
      ...(context.route ? { route: context.route } : {}),
    });
  }

  public isRetryable(failure: RuntimeModelFailure): boolean {
    return isRetryableFailureClass(failure.failureClass);
  }

  public isFallbackEligible(failure: RuntimeModelFailure): boolean {
    return isFallbackEligibleFailureClass(failure.failureClass);
  }

  /**
   * Bounded retry delay for a retryable failure.
   * `Retry-After` from the provider wins when present (capped); otherwise
   * exponential backoff with a hard ceiling. Non-retryable classes never wait.
   * `attempt` is 1-based (1 = first retry).
   */
  public retryDelayMs(failure: RuntimeModelFailure, attempt: number): number {
    if (!this.isRetryable(failure)) {
      return 0;
    }
    if (failure.retryAfterMs !== undefined && failure.retryAfterMs >= 0) {
      return Math.min(failure.retryAfterMs, MAX_RETRY_DELAY_MS);
    }
    const exponent = Math.max(0, attempt - 1);
    return Math.min(BASE_RETRY_DELAY_MS * 2 ** exponent, MAX_RETRY_DELAY_MS);
  }

  /**
   * Decide what the hot path may do after a failed model attempt.
   * `fallbackAllowed` carries the caller/user-stack pin; it can only ever
   * *reduce* what the policy allows, never expand it.
   *
   * Compatibility contract with the preserved legacy loop: every class except
   * cancellation and credential failures may advance the user stack when
   * fallback is allowed (unclassified errors included — the user stack is an
   * explicit, receipt-recorded choice, never a silent vendor swap).
   */
  public decideAttemptRetry(failure: RuntimeModelFailure, fallbackAllowed: boolean): RuntimeAttemptDecision {
    const failureClass = failure.failureClass;
    // Cancellation and credential failures are never hidden behind a model or
    // provider switch (plan §7.6: "Nunca trocar silenciosamente de provider
    // após erro de autenticação").
    if (failureClass === 'aborted' || failureClass === 'authentication' || failureClass === 'authorization') {
      return { retryNextModel: false, switchProvider: false, surface: true };
    }
    const retryNextModel = this.isRetryable(failure) || failureClass === 'not_found';
    const switchProvider = fallbackAllowed && !this.isTerminalForProviderChain(failureClass);
    return { retryNextModel, switchProvider, surface: !retryNextModel && !switchProvider };
  }

  private isTerminalForProviderChain(failureClass: RuntimeFailureClass): boolean {
    return failureClass === 'aborted' || failureClass === 'authentication' || failureClass === 'authorization';
  }

  /**
   * Wrap a classified failure as the discriminated canonical error.
   *
   * The message carries the sanitized cause only. The next step is a separate
   * signal: it lives in `nextStep(failureClass)` and reaches the operator
   * through the unified failure presentation, which composes it in the
   * operator's language. Gluing it into the message made the same guidance
   * travel raw wherever the error surfaced.
   */
  public toError(failure: RuntimeModelFailure): RuntimeModelFailureError {
    return new RuntimeModelFailureError({ ...failure });
  }

  public nextStep(failureClass: RuntimeFailureClass): string {
    switch (failureClass) {
      case 'authentication':
        return 'Verify the provider credential, then retry with `zavorth providers switch` or setup.';
      case 'authorization':
        return 'Confirm the account or key is permitted for this model.';
      case 'not_found':
        return 'Choose an installed model, or fall back to a provider that serves it.';
      case 'rate_limited':
        return 'Wait for the rate-limit window (retry-after is reported when available) or switch model.';
      case 'invalid_request':
        return 'Correct the request payload or tool schema; this is deterministic and will not be retried.';
      case 'provider_unavailable':
        return 'The provider is busy or down; retry shortly or fall back to another provider.';
      case 'network':
        return 'Check connectivity to the provider endpoint and retry.';
      case 'malformed_response':
        return 'The provider reply could not be parsed; inspect the sanitized diagnostics.';
      case 'aborted':
        return 'The request was cancelled by the caller.';
      default:
        return 'Inspect the sanitized error and route receipt for details.';
    }
  }

  /** Build a classified failure for a message the runtime raises directly (e.g. no provider). */
  public failureFromMessage(
    message: string,
    context: RuntimeFailureContext,
    failureClass: RuntimeFailureClass = 'unknown',
  ): RuntimeModelFailure {
    return {
      failureClass,
      message,
      providerId: context.providerId,
      modelId: context.modelId || '',
      protocol: context.protocol,
      contractVersion: RUNTIME_FAILURE_TAXONOMY_CONTRACT_VERSION,
    };
  }
}
