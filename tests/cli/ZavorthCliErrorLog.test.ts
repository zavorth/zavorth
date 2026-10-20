import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  beforeAll,
  afterAll,
  jest,
} from '@jest/globals';

import { logCliError as logCliErrorFromInfrastructure } from '../../src/presentation/cli/ZavorthCliCommonInfrastructure.js';
import { logCliError as logCliErrorFromCommandRuntime } from '../../src/presentation/cli/ZavorthCliCommandRuntime.js';
import { getI18nService } from '../../src/i18n/index.js';

/**
 * Phase U2: both `logCliError` entry points route through the unified
 * failure-presentation core. The caller message is a classification signal,
 * never user-facing copy: the operator sees the composed lines (what
 * happened / likely cause / next step / try), the humanized reset line when
 * present, the correlation reference, and — in debug mode only — the
 * redacted details line. No raw `err.message`, ever (LEI ZERO).
 */

const i18n = getI18nService();
let originalLocale: string;
let originalDebugFailures: string | undefined;
let stderrWrite: jest.Spied<typeof process.stderr.write>;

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

beforeEach(() => {
  stderrWrite = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
});

afterEach(() => {
  stderrWrite.mockRestore();
});

function writtenOutput(): string {
  return stderrWrite.mock.calls.map((call) => String(call[0])).join('');
}

describe('logCliError — both entry points route through the failure report', () => {
  it('common-infrastructure entry point writes title + composed copy + reference, never the raw message', async () => {
    // Environment guards: the jest runner pipes stderr (non-TTY) and the
    // argv carries no --json, so the plain branch writes `${title}: ${body}\n`.
    expect(process.stderr.isTTY).toBeFalsy();
    expect(process.argv).not.toContain('--json');

    await logCliErrorFromInfrastructure('connect ECONNREFUSED 127.0.0.1:4311', 'Runtime Error');

    const output = writtenOutput();
    expect(output).toContain('Runtime Error: What happened: The local runtime is not available right now.');
    expect(output).toContain('Likely cause: ');
    expect(output).toContain('Next step: ');
    expect(output).toContain('Try: zavorth doctor');
    expect(output).toMatch(/^Reference: err_[0-9a-f]{8}$/m);
    // The caller message is a classification signal only (LEI ZERO belt).
    expect(output).not.toContain('ECONNREFUSED');
    expect(output.endsWith('\n')).toBe(true);
  });

  it('command-runtime entry point routes identically', async () => {
    await logCliErrorFromCommandRuntime('stdin is not a tty', 'Non-Interactive');

    const output = writtenOutput();
    expect(output).toContain('Non-Interactive: What happened: This command needs an interactive terminal.');
    expect(output).toContain('Try: zavorth doctor');
    expect(output).not.toContain('stdin is not a tty');
  });

  it('defaults the title to Zavorth Error', async () => {
    await logCliErrorFromInfrastructure('connect ECONNREFUSED 127.0.0.1:4311');
    expect(writtenOutput()).toContain('Zavorth Error: What happened: The local runtime is not available right now.');
  });
});

describe('logCliError — structured failures and signals', () => {
  it('lets a structured provider failure win over the fallback message (L5)', async () => {
    await logCliErrorFromCommandRuntime('junk fallback message marker-xyzzy', 'Provider Error', {
      error: Object.assign(new Error('junk'), { category: 'quota' }),
    });

    const output = writtenOutput();
    expect(output).toContain('What happened: The billing quota on the provider is used up.');
    expect(output).toContain('Try: zavorth providers switch');
    expect(output).not.toContain('marker-xyzzy');
  });

  it('interpolates the provider label into the composed copy', async () => {
    await logCliErrorFromInfrastructure('upstream unavailable', 'Provider Error', {
      providerLabel: 'OpenAI',
      error: Object.assign(new Error('service unavailable'), { status: 503 }),
    });

    expect(writtenOutput()).toContain('What happened: OpenAI could not serve the request right now.');
  });

  it('humanizes the rate-limit reset window instead of surfacing the raw timestamp (L3)', async () => {
    await logCliErrorFromInfrastructure('rate limited', 'Rate Limited', {
      error: Object.assign(new Error('too many requests'), {
        status: 429,
        retryAfterMs: 65 * 60_000 + 30_000,
      }),
    });

    const output = writtenOutput();
    expect(output).toMatch(/Limit resets at \d{2}:\d{2} \(in 1h 05m\)/);
    expect(output).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });
});

describe('logCliError — debug details (LEI ZERO)', () => {
  it('appends the redacted details line only when debug is on', async () => {
    await logCliErrorFromInfrastructure('connect ECONNREFUSED 127.0.0.1:4311', 'Quiet', {
      debug: false,
    });
    expect(writtenOutput()).not.toContain('Details: ');

    await logCliErrorFromInfrastructure('connect ECONNREFUSED 127.0.0.1:4311', 'Loud', {
      debug: true,
    });
    expect(writtenOutput()).toContain('Details: ');
  });

  it('masks a live secret before the debug details line can surface it', async () => {
    const liveSecret = 'sk-live-secret-value-DO-NOT-LEAK';
    await logCliErrorFromCommandRuntime(`connection refused using ${liveSecret}`, 'Debug Case', {
      debug: true,
    });

    const output = writtenOutput();
    expect(output).toContain('Details: ');
    expect(output).not.toContain(liveSecret);
  });
});
