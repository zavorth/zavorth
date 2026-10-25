import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';

import { buildZavorthCliFailureReport } from '../../../../src/presentation/cli/ZavorthCliFailureReport.js';
import { getI18nService } from '../../../../src/i18n/index.js';

/**
 * Phase U2: `buildZavorthCliFailureReport` is the routing core behind
 * `logCliError`. Every CLI failure is classified into the unified descriptor
 * and composed into localized lines; the raw caller message never reaches
 * the user-facing output (it is only a classification signal of last
 * resort), and a structured failure passed through `error` wins over it
 * (gate finding L5).
 */

const i18n = getI18nService();
let originalLocale: string;
let originalDebugFailures: string | undefined;

beforeAll(() => {
  originalLocale = i18n.getLocale();
  i18n.setLocale('en');
  originalDebugFailures = process.env.ZAVORTH_DEBUG_FAILURES;
  delete process.env.ZAVORTH_DEBUG_FAILURES;
});

afterAll(() => {
  i18n.setLocale(originalLocale);
  if (originalDebugFailures !== undefined) {
    process.env.ZAVORTH_DEBUG_FAILURES = originalDebugFailures;
  }
});

describe('buildZavorthCliFailureReport — routing through the descriptor', () => {
  it('routes a connection failure into composed copy plus the real try command', () => {
    const report = buildZavorthCliFailureReport({ message: 'connect ECONNREFUSED 127.0.0.1:4311' });

    expect(report.presentation.taxon).toEqual({ class: 'operational', code: 'runtime_not_running' });
    expect(report.lines[0]).toBe('What happened: The local runtime is not available right now.');
    expect(report.lines.some((line) => line.startsWith('Likely cause: '))).toBe(true);
    expect(report.lines.some((line) => line.startsWith('Next step: '))).toBe(true);
    expect(report.lines).toContain('Try: zavorth doctor');
  });

  it('never echoes the raw caller message into the user-facing lines', () => {
    const report = buildZavorthCliFailureReport({
      message: 'ECONNREFUSED raw-caller-marker-xyzzy on loopback',
    });

    const all = report.lines.join('\n');
    expect(all).not.toContain('raw-caller-marker-xyzzy');
    expect(all).not.toContain('ECONNREFUSED');
  });

  it('appends the correlation reference for support', () => {
    const report = buildZavorthCliFailureReport({ message: 'connect ECONNREFUSED 127.0.0.1:4311' });
    expect(report.lines.join('\n')).toMatch(/^Reference: err_[0-9a-f]{8}$/m);
  });

  it('returns the descriptor the lines were projected from', () => {
    const report = buildZavorthCliFailureReport({ message: 'stdin is not a tty' });
    expect(report.presentation.severity).toBe('blocked');
    expect(report.lines[0]).toBe('What happened: This command needs an interactive terminal.');
    expect(report.lines).toContain('Try: zavorth doctor');
  });
});

describe('buildZavorthCliFailureReport — structured failures win (L5)', () => {
  it('lets a provider category win over the fallback message for classification', () => {
    const report = buildZavorthCliFailureReport({
      message: 'junk fallback message marker-xyzzy',
      error: Object.assign(new Error('junk'), { category: 'quota' }),
    });

    expect(report.presentation.taxon).toEqual({ class: 'rate_limited', code: 'quota_exhausted' });
    expect(report.lines[0]).toBe('What happened: The billing quota on the provider is used up.');
    expect(report.lines).toContain('Try: zavorth providers switch');
    expect(report.lines.join('\n')).not.toContain('marker-xyzzy');
  });

  it('interpolates the provider label into the composed copy', () => {
    const report = buildZavorthCliFailureReport({
      message: 'upstream unavailable',
      providerLabel: 'OpenAI',
      error: Object.assign(new Error('service unavailable'), { status: 503 }),
    });

    expect(report.presentation.taxon).toEqual({ class: 'provider_unavailable', code: 'overloaded' });
    expect(report.lines[0]).toBe('What happened: OpenAI could not serve the request right now.');
    expect(report.lines).toContain('Try: zavorth providers switch | zavorth doctor');
  });
});

describe('buildZavorthCliFailureReport — resetsAt humanization (L3)', () => {
  it('adds the humanized reset line and keeps the raw ISO timestamp out of the lines', () => {
    const report = buildZavorthCliFailureReport({
      message: 'rate limited',
      error: Object.assign(new Error('too many requests'), {
        status: 429,
        retryAfterMs: 65 * 60_000 + 30_000,
      }),
    });

    expect(report.presentation.taxon).toEqual({ class: 'rate_limited', code: 'rate_limit' });
    // 30s of headroom pins the humanized window at 1h 05m across the
    // classify→compose gap inside the same synchronous call.
    const resetsLine = report.lines.find((line) => line.startsWith('Limit resets at '));
    expect(resetsLine).toMatch(/^Limit resets at \d{2}:\d{2} \(in 1h 05m\)$/);
    // Rate-limit recovery is affordance-only: no Try line, and never a raw
    // ISO timestamp in the surfaced prose.
    expect(report.lines.some((line) => line.startsWith('Try: '))).toBe(false);
    expect(report.lines.join('\n')).not.toContain(report.presentation.resetsAt as string);
  });
});

describe('buildZavorthCliFailureReport — debug details (LEI ZERO)', () => {
  it('exposes the redacted details line only in debug mode', () => {
    const quiet = buildZavorthCliFailureReport({
      message: 'connect ECONNREFUSED 127.0.0.1:4311',
      debug: false,
    });
    expect(quiet.lines.some((line) => line.startsWith('Details: '))).toBe(false);

    const loud = buildZavorthCliFailureReport({
      message: 'connect ECONNREFUSED 127.0.0.1:4311',
      debug: true,
    });
    expect(loud.lines.some((line) => line.startsWith('Details: '))).toBe(true);
  });

  it('masks a live secret carried by the message before any line can surface it', () => {
    const liveSecret = 'sk-live-secret-value-DO-NOT-LEAK';
    const report = buildZavorthCliFailureReport({
      message: `connection refused using ${liveSecret}`,
      debug: true,
    });

    const detailsLine = report.lines.find((line) => line.startsWith('Details: '));
    expect(detailsLine).toBeDefined();
    expect(detailsLine).not.toContain(liveSecret);
    expect(report.lines.join('\n')).not.toContain(liveSecret);
  });
});
