import { describe, it, expect } from '@jest/globals';

import {
  classifyFailurePresentation,
  operationalKindFromMessage,
} from '../../../../src/domain/surface/application/failure-presentation/classifyFailurePresentation.js';
import { FailurePresentationError } from '../../../../src/domain/surface/application/failure-presentation/FailurePresentationError.js';

describe('classifyFailurePresentation — explicit situation signals (phase U5)', () => {
  it('uses the explicit runtime failure class over the message heuristics', () => {
    const presentation = classifyFailurePresentation({
      failureClass: 'authentication',
      error: new Error('some unrelated wording that would otherwise map elsewhere'),
    });

    expect(presentation.taxon).toEqual({ class: 'authentication', code: 'auth' });
    expect(presentation.severity).toBe('blocked');
    expect(presentation.retryable).toBe(false);
  });

  it('keeps the billing 402 refinement for an explicit failure class', () => {
    const presentation = classifyFailurePresentation({
      failureClass: 'invalid_request',
      httpStatus: 402,
      error: new Error('payment required'),
    });

    expect(presentation.taxon).toEqual({ class: 'rate_limited', code: 'quota_exhausted' });
    expect(presentation.recovery).toEqual(['topUpBilling', 'switchProvider']);
  });

  it('uses the explicit operational situation over the message heuristics', () => {
    const presentation = classifyFailurePresentation({
      operationalCode: 'provider_not_configured',
      providerLabel: 'openai',
      error: new Error('anything at all'),
    });

    expect(presentation.taxon).toEqual({ class: 'operational', code: 'provider_not_configured' });
    expect(presentation.severity).toBe('blocked');
    expect(presentation.providerLabel).toBe('openai');
  });

  it('keeps the canonical runtime failure authoritative over an explicit operational code', () => {
    const presentation = classifyFailurePresentation({
      failure: {
        failureClass: 'network',
        message: 'connection reset',
        providerId: 'openai',
        modelId: 'gpt-4o',
        protocol: 'openai',
        contractVersion: 'runtime-failure-taxonomy/v1',
      },
      operationalCode: 'provider_not_configured',
    });

    expect(presentation.taxon.class).toBe('network');
  });

  it('keeps the provider category authoritative over an explicit operational code', () => {
    const presentation = classifyFailurePresentation({
      operationalCode: 'provider_not_configured',
      error: Object.assign(new Error('quota reached'), { category: 'quota' }),
    });

    expect(presentation.taxon).toEqual({ class: 'rate_limited', code: 'quota_exhausted' });
  });

  it('still falls back to the message heuristics when no explicit signal is given', () => {
    const presentation = classifyFailurePresentation({
      error: new Error('connect ECONNREFUSED 127.0.0.1:4311'),
    });

    expect(presentation.taxon).toEqual({ class: 'operational', code: 'runtime_not_running' });
  });

  it('never leaks a live secret value into the descriptor', () => {
    const liveSecret = 'sk-live-secret-value-DO-NOT-LEAK';
    const presentation = classifyFailurePresentation({
      operationalCode: 'provider_not_configured',
      error: new Error(`provider rejected the key ${liveSecret}`),
    });

    expect(JSON.stringify(presentation)).not.toContain(liveSecret);
  });
});

describe('FailurePresentationError — phase U5', () => {
  it('carries the descriptor and composes the localized message', () => {
    const presentation = classifyFailurePresentation({
      operationalCode: 'provider_not_configured',
      providerLabel: 'openai',
    });
    const error = new FailurePresentationError(presentation);

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('FailurePresentationError');
    expect(error.presentation).toBe(presentation);
    expect(error.presentation.providerLabel).toBe('openai');
    expect(error.message).toContain('No usable provider or model is configured');
  });

  it('exposes the user-facing lines for the failure', () => {
    const presentation = classifyFailurePresentation({
      operationalCode: 'provider_not_configured',
      providerLabel: 'openai',
    });
    const lines = new FailurePresentationError(presentation).toUserFacingLines();

    expect(lines[0]).toContain('What happened:');
    expect(lines[1]).toContain('Likely cause:');
    expect(lines[2]).toContain('Next step:');
    expect(lines.some((line) => line.startsWith('Try:'))).toBe(true);
  });

  it('never leaks a live secret value into the user-facing lines', () => {
    const liveSecret = 'sk-live-secret-value-DO-NOT-LEAK';
    const presentation = classifyFailurePresentation({
      operationalCode: 'provider_not_configured',
      error: new Error(`provider rejected the key ${liveSecret}`),
    });
    const lines = new FailurePresentationError(presentation).toUserFacingLines();

    expect(lines.join('\n')).not.toContain(liveSecret);
  });
});

describe('operationalKindFromMessage — phase U5 regression guard', () => {
  it('keeps the heuristic table reachable for callers without an explicit signal', () => {
    expect(operationalKindFromMessage('no model available for provider')).toBe('provider_not_configured');
    expect(operationalKindFromMessage('something entirely new')).toBe('unexpected');
  });
});
