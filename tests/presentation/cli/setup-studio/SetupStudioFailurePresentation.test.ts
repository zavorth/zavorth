import { describe, it, expect } from '@jest/globals';

import { buildZavorthCliFailureReport } from '../../../../src/presentation/cli/ZavorthCliFailureReport.js';
import { getI18nService } from '../../../../src/i18n/index.js';

/**
 * Phase U5: the setup studio composes its failure output through the
 * unified failure presentation, so the operator reads the same explanation
 * every other surface shows.
 */
describe('setup studio failure rendering — phase U5', () => {
  it('composes the failure lines through the unified report', () => {
    const report = buildZavorthCliFailureReport({
      message: 'connect ECONNREFUSED 127.0.0.1:4311',
      error: new Error('connect ECONNREFUSED 127.0.0.1:4311'),
    });

    expect(report.lines[0]).toContain('What happened:');
    expect(report.lines[1]).toContain('Likely cause:');
    expect(report.lines[2]).toContain('Next step:');
    expect(report.lines.join('\n')).not.toContain('ECONNREFUSED');
  });

  it('keeps the correlation reference so the failure can be traced', () => {
    const report = buildZavorthCliFailureReport({
      message: 'provider refused the request',
      error: new Error('provider refused the request'),
    });

    expect(report.presentation.reference).toMatch(/^err_[0-9a-f]{8}$/);
    expect(report.lines.some((line) => line.startsWith('Reference:'))).toBe(true);
  });

  it('never leaks a live secret value into the composed lines', () => {
    const liveSecret = 'sk-live-secret-value-DO-NOT-LEAK';
    const report = buildZavorthCliFailureReport({
      message: `provider rejected the key ${liveSecret}`,
      error: new Error(`provider rejected the key ${liveSecret}`),
    });

    expect(report.lines.join('\n')).not.toContain(liveSecret);
  });

  it('composes the failure in the ambient locale', () => {
    const i18n = getI18nService();
    const original = i18n.getLocale();
    try {
      i18n.setLocale('en');
      const english = buildZavorthCliFailureReport({ message: 'boom', error: new Error('boom') });
      i18n.setLocale('pt');
      const portuguese = buildZavorthCliFailureReport({ message: 'boom', error: new Error('boom') });

      expect(portuguese.lines[0]).not.toBe(english.lines[0]);
      expect(portuguese.lines[0]).toContain('O que aconteceu');
    } finally {
      i18n.setLocale(original);
    }
  });
});
