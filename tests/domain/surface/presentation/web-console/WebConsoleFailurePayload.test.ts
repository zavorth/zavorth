import { describe, it, expect } from '@jest/globals';

import {
  buildFailurePresentationPayload,
  buildWebConsoleFailurePayload,
  WEB_CONSOLE_FAILURE_PRESENTATION_VERSION,
} from '../../../../../src/domain/surface/presentation/web-console/WebConsoleFailurePayload.js';
import { getI18nService } from '../../../../../src/i18n/index.js';

const i18n = getI18nService();

describe('buildWebConsoleFailurePayload — phase U3', () => {
  it('composes localized copy and never carries the raw error message', () => {
    const payload = buildWebConsoleFailurePayload(
      new Error('connect ECONNREFUSED 127.0.0.1:4311 raw-marker'),
    );

    expect(payload.ok).toBe(false);
    expect(payload.error).toBe('operational/runtime_not_running');
    expect(payload.presentation.version).toBe(WEB_CONSOLE_FAILURE_PRESENTATION_VERSION);
    expect(payload.presentation.whatHappened.length).toBeGreaterThan(0);
    expect(payload.presentation.likelyCause.length).toBeGreaterThan(0);
    expect(payload.presentation.nextStep.length).toBeGreaterThan(0);
    expect(JSON.stringify(payload)).not.toContain('raw-marker');
    expect(JSON.stringify(payload)).not.toContain('ECONNREFUSED');
  });

  it('maps an HTTP status onto the matching taxon', () => {
    const payload = buildWebConsoleFailurePayload(new Error('boom'), { httpStatus: 429 });

    expect(payload.presentation.taxon).toEqual({ class: 'rate_limited', code: 'rate_limit' });
    expect(payload.presentation.severity).toBe('recoverable');
    expect(payload.presentation.retryable).toBe(true);
  });

  it('maps a provider category onto the matching taxon', () => {
    const payload = buildWebConsoleFailurePayload(
      Object.assign(new Error('provider says no'), { category: 'quota' }),
    );

    expect(payload.presentation.taxon).toEqual({ class: 'rate_limited', code: 'quota_exhausted' });
    expect(payload.presentation.retryable).toBe(false);
    expect(payload.presentation.tryCommands).toEqual(['zavorth providers switch']);
  });

  it('never leaks a live secret value into the payload', () => {
    const liveSecret = 'sk-live-secret-value-DO-NOT-LEAK';
    const payload = buildWebConsoleFailurePayload(
      new Error(`provider rejected the request with key ${liveSecret}`),
    );

    expect(JSON.stringify(payload)).not.toContain(liveSecret);
  });

  it('composes the payload in the ambient locale', () => {
    const originalLocale = i18n.getLocale();
    try {
      i18n.setLocale('en');
      const english = buildWebConsoleFailurePayload(new Error('boom'));

      i18n.setLocale('pt');
      const portuguese = buildWebConsoleFailurePayload(new Error('boom'));

      expect(portuguese.presentation.whatHappened).not.toBe(english.presentation.whatHappened);
      expect(portuguese.presentation.whatHappened.length).toBeGreaterThan(0);
    } finally {
      i18n.setLocale(originalLocale);
    }
  });
});

describe('buildFailurePresentationPayload — phase U3', () => {
  it('keeps the descriptor metadata and the composed copy in one wire shape', () => {
    const payload = buildWebConsoleFailurePayload(new Error('boom'), { httpStatus: 503 });

    expect(payload.presentation).toEqual(expect.objectContaining({
      version: WEB_CONSOLE_FAILURE_PRESENTATION_VERSION,
      taxon: { class: 'provider_unavailable', code: 'overloaded' },
      severity: expect.any(String),
      retryable: expect.any(Boolean),
      whatHappened: expect.any(String),
      likelyCause: expect.any(String),
      nextStep: expect.any(String),
      tryCommands: expect.any(Array),
    }));
    expect(payload.presentation.resetsAt).toBeNull();
  });
});
