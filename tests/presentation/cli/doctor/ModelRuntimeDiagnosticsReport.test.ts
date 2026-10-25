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
