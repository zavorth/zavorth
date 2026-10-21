import {
  RuntimeFailurePolicy,
  type RuntimeFailureContext,
} from '../../../src/domain/providers/infrastructure/llm/RuntimeFailurePolicy.js';
import {
  RuntimeModelFailureError,
  type RuntimeModelFailure,
} from '../../../src/contracts/runtime/model/index.js';

const context: RuntimeFailureContext = {
  providerId: 'openrouter',
  modelId: 'test-model',
  protocol: 'openai_compatible',
};

const policy = new RuntimeFailurePolicy();

function httpError(status: number, message = 'request failed'): Error & { status: number } {
  return Object.assign(new Error(`${message}: HTTP ${status}`), { status });
}

function rateLimited(retryAfterMs?: number): RuntimeModelFailure {
  const error = httpError(429, 'rate limited');
  if (retryAfterMs !== undefined) {
    Object.assign(error, { retryAfterMs });
  }
  return policy.classify(error, context);
}

describe('RuntimeFailurePolicy (Phase 2)', () => {
  it('classifies auth failures and blocks both model retry and provider hop (never silent switch)', () => {
    for (const status of [401, 403]) {
      const failure = policy.classify(httpError(status), context);
      const decision = policy.decideAttemptRetry(failure, true);
      expect(decision).toEqual({ retryNextModel: false, switchProvider: false, surface: true });
    }
  });

  it('classifies 404 as not_found: next model may retry and the stack may advance', () => {
    const failure = policy.classify(httpError(404), context);
    expect(failure.failureClass).toBe('not_found');
    const decision = policy.decideAttemptRetry(failure, true);
    expect(decision.retryNextModel).toBe(true);
    expect(decision.switchProvider).toBe(true);
    expect(decision.surface).toBe(false);
  });

  it('classifies 429 as rate_limited and carries retry-after', () => {
    const failure = rateLimited(2500);
    expect(failure.failureClass).toBe('rate_limited');
    expect(failure.retryAfterMs).toBe(2500);
    const decision = policy.decideAttemptRetry(failure, true);
    expect(decision.retryNextModel).toBe(true);
    expect(decision.surface).toBe(false);
  });

  it('treats 429 as not-retryable on a pinned hop', () => {
    const decision = policy.decideAttemptRetry(rateLimited(), false);
    expect(decision.switchProvider).toBe(false);
  });

  it('classifies 5xx as provider_unavailable (transient chain advance)', () => {
    for (const status of [500, 502, 503, 529]) {
      const failure = policy.classify(httpError(status), context);
      expect(failure.failureClass).toBe('provider_unavailable');
      expect(policy.decideAttemptRetry(failure, true).surface).toBe(false);
    }
  });

  it('classifies timeouts and socket failures as network', () => {
    expect(policy.classify(new Error('ETIMEDOUT after 30000ms'), context).failureClass).toBe('network');
    expect(policy.classify(new Error('socket hang up'), context).failureClass).toBe('network');
  });

  it('classifies schema/invalid-request failures as invalid_request (no model retry)', () => {
    const failure = policy.classify(new Error('400 invalid_request: tool schema is invalid'), context);
    expect(failure.failureClass).toBe('invalid_request');
    expect(policy.decideAttemptRetry(failure, true).retryNextModel).toBe(false);
  });

  it('recognizes caller aborts as aborted and always surfaces them', () => {
    const abortError = Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
    const failure = policy.classify(abortError, context);
    expect(failure.failureClass).toBe('aborted');
    expect(policy.decideAttemptRetry(failure, true)).toEqual({
      retryNextModel: false,
      switchProvider: false,
      surface: true,
    });
  });

  it('keeps the preserved user-stack behavior for unclassifiable failures (receipt-recorded, not silent)', () => {
    const failure = policy.classify(new Error('primary failed'), context);
    expect(failure.failureClass).toBe('unknown');
    const decision = policy.decideAttemptRetry(failure, true);
    expect(decision.switchProvider).toBe(true);
    expect(policy.decideAttemptRetry(failure, false).switchProvider).toBe(false);
  });

  it('wraps failures with provider/model/protocol context and no glued next step', () => {
    const failure = policy.classify(httpError(401, 'invalid api key'), context);
    const error = policy.toError(failure);
    expect(error).toBeInstanceOf(RuntimeModelFailureError);
    expect(error.failure.failureClass).toBe('authentication');
    expect(error.failure.providerId).toBe('openrouter');
    expect(error.failure.modelId).toBe('test-model');
    expect(error.failure.protocol).toBe('openai_compatible');
    // The message carries the cause only; the next step reaches the operator
    // through the unified failure presentation.
    expect(error.message).toBe(failure.message);
    expect(error.message).not.toContain('Next step:');
    expect(policy.nextStep('authentication')).toContain('zavorth providers switch');
  });

  it('does not leak credential values that the classifier already redacted', () => {
    const failure = policy.classify(
      Object.assign(new Error('invalid api key sk-test12345678901234567890')),
      context,
    );
    expect(failure.failureClass).toBe('authentication');
    expect(failure.message).not.toContain('sk-test12345678901234567890');
  });
});
