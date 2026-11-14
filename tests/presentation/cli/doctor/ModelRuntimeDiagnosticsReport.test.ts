import { describe, it, expect } from '@jest/globals';

import { ModelRuntimeDiagnosticsService } from '../../../../src/domain/providers/infrastructure/llm/ModelRuntimeDiagnosticsService.js';
import { renderModelRuntimeDiagnosticsReport } from '../../../../src/presentation/cli/doctor/ModelRuntimeDiagnosticsReport.js';
import { getI18nService } from '../../../../src/i18n/ZavorthI18nService.js';

/**
 * The doctor report is a presentation concern: the domain produces the
 * snapshot, the presentation layer renders it. Route failures are explained
 * through the unified failure presentation (what happened / likely cause /
 * next step), never through a raw diagnostic line.
 */
describe('ModelRuntimeDiagnosticsReport (operator-facing report)', () => {
  const failingEngine = {
    resolveRoute: () => {
      throw new Error('route unavailable');
    },
    listContextPressureSnapshots: () => [],
  } as never;

  it('explains an unresolvable route through the unified failure presentation', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: failingEngine });

    const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot());

    expect(report).toContain('What happened');
    expect(report).toContain('Likely cause');
    expect(report).toContain('Next step');
    expect(report).not.toContain('unavailable (');
  });

  it('renders the report in the requested locale', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: failingEngine });

    const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot(), { locale: 'en' });

    expect(report).toContain('Model Runtime Diagnostics');
    expect(report).toContain('Route:');
  });

  it('keeps the raw diagnostic message out of the report', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: failingEngine });

    const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot());

    expect(report).not.toContain('route unavailable');
  });

  it('reports the route without the raw failure shape when the route resolves', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({
      engine: {
        resolveRoute: () => ({
          providerId: 'acme',
          modelId: 'acme/chat',
          protocol: 'openai',
          baseUrl: 'https://api.acme.test/v1',
          credentialRef: 'env:ACME_API_KEY',
          toolCalling: true,
          streaming: true,
          capabilities: { chat: true, tools: true, vision: false, reasoning: false },
        }),
        routeCapabilityEvidence: () => [],
        listContextPressureSnapshots: () => [],
      } as never,
    });

    const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot());

    expect(report).toContain('acme / acme/chat via openai @ https://api.acme.test/v1');
    expect(report).toContain('credential: env:ACME_API_KEY');
    expect(report).not.toContain('What happened');
  });

  it('renders the session journal health and the recorded spend', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({
      engine: failingEngine,
      sessionDiagnostics: {
        describeSessionHealth: () => ({
          mirror: {
            status: 'degraded',
            trackedSessions: 2,
            lastError: 'disk full',
            lastFailureAt: '2026-11-14T00:00:00.000Z',
            recoveredAppends: 3,
          },
          spend: {
            sessions: 2,
            turns: 5,
            inputTokens: 100,
            outputTokens: 40,
            cacheReadTokens: 10,
            cacheWriteTokens: 0,
            costUsd: 1.5,
            unpricedTurns: 2,
          },
        }),
      },
    });

    const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot(), { locale: 'en' });

    expect(report).toContain('Session journal:');
    expect(report).toContain('degraded');
    expect(report).toContain('1.5000 USD');
    expect(report).toContain('2 unpriced turn(s)');
  });

  it('renders the token pricing source health', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({
      engine: failingEngine,
      tokenPricing: {
        quote: (modelId, providerId) => ({
          status: 'unpriced',
          modelId,
          providerId: providerId ?? null,
          source: 'pricing-subsystem',
          rates: null,
          updatedAt: null,
          free: false,
          freshness: 'stale',
        }),
        describe: () => ({
          status: 'degraded',
          source: 'pricing-subsystem',
          freshness: 'stale',
          updatedAt: '2026-11-14T00:00:00.000Z',
          detail: 'the persisted override file is malformed',
        }),
      },
    });

    const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot(), { locale: 'en' });

    expect(report).toContain('Token pricing:');
    expect(report).toContain('degraded');
    expect(report).toContain('pricing-subsystem');
  });

  it('reports an unavailable session journal instead of a zero spend', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({
      engine: failingEngine,
      sessionDiagnostics: {
        describeSessionHealth: () => ({
          mirror: {
            status: 'ok',
            trackedSessions: 0,
            lastError: null,
            lastFailureAt: null,
            recoveredAppends: 0,
          },
          spend: null,
        }),
      },
    });

    const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot(), { locale: 'en' });

    expect(report).toContain('Session journal:');
    expect(report).toContain('spend: unavailable');
    expect(report).not.toContain('0.0000 USD');
  });

  it('says when no session journal is attached', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: failingEngine });

    const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot(), { locale: 'en' });

    expect(report).toContain('(session journal diagnostics unavailable)');
  });

  it('falls back to the English copy when a locale has no session journal section', () => {
    const diagnostics = new ModelRuntimeDiagnosticsService({
      engine: failingEngine,
      sessionDiagnostics: {
        describeSessionHealth: () => ({
          mirror: {
            status: 'ok',
            trackedSessions: 1,
            lastError: null,
            lastFailureAt: null,
            recoveredAppends: 0,
          },
          spend: {
            sessions: 1,
            turns: 2,
            inputTokens: 10,
            outputTokens: 5,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
            costUsd: 0,
            unpricedTurns: 2,
          },
        }),
      },
    });

    const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot(), { locale: 'pt' });

    // The Portuguese catalog has no session journal section: the English
    // copy is used instead of the raw key.
    expect(report).not.toContain('diagnostics.modelRuntime.sessionJournal');
    expect(report).toContain('Session journal:');
  });

  it('resolves the report copy through the localization facade', () => {
    const i18n = getI18nService();
    const previousLocale = i18n.getLocale();
    try {
      i18n.setLocale('en');
      const diagnostics = new ModelRuntimeDiagnosticsService({ engine: failingEngine });
      const report = renderModelRuntimeDiagnosticsReport(diagnostics.snapshot());
      expect(report).toContain('Provider plugins:');
    } finally {
      i18n.setLocale(previousLocale);
    }
  });
});
