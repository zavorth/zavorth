import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';

import {
  allZavorthFailureKinds,
  buildZavorthFailureExplanation,
  classifyZavorthFailureKind,
  renderZavorthFailureExplanation,
  type ZavorthFailureKind,
  type ZavorthFailureSeverity,
} from '../../../../src/presentation/cli/ZavorthCliFailureExplanation.js';
import { classifyFailurePresentation } from '../../../../src/domain/surface/application/failure-presentation/classifyFailurePresentation.js';
import { getI18nService } from '../../../../src/i18n/index.js';

/**
 * Phase U2: `buildZavorthFailureExplanation` is a projection of the unified
 * failure-presentation descriptor onto the `ZavorthFailureExplanation/v1`
 * wire. The wire shape, its constant fields and the GoRenderer output must
 * stay byte-identical — these tests pin the two real GoRenderer call shapes,
 * the descriptor-derived path, and the exact render format.
 */

const i18n = getI18nService();
let originalLocale: string;
let originalNoColor: string | undefined;
let originalDebugFailures: string | undefined;

beforeAll(() => {
  originalLocale = i18n.getLocale();
  // Pin the ambient locale (copy composition) and plain-text rendering so the
  // exact-format assertions below are deterministic in every environment.
  i18n.setLocale('en');
  originalNoColor = process.env.NO_COLOR;
  process.env.NO_COLOR = '1';
  originalDebugFailures = process.env.ZAVORTH_DEBUG_FAILURES;
  delete process.env.ZAVORTH_DEBUG_FAILURES;
});

afterAll(() => {
  i18n.setLocale(originalLocale);
  if (originalNoColor === undefined) {
    delete process.env.NO_COLOR;
  } else {
    process.env.NO_COLOR = originalNoColor;
  }
  if (originalDebugFailures !== undefined) {
    process.env.ZAVORTH_DEBUG_FAILURES = originalDebugFailures;
  }
});

describe('buildZavorthFailureExplanation — GoRenderer call shapes stay byte-identical', () => {
  it('projects the formatZavorthGoFailure input shape exactly onto the v1 wire', () => {
    const explanation = buildZavorthFailureExplanation({
      kind: 'runtime-not-running',
      error: new Error('connect ECONNREFUSED 127.0.0.1:4311'),
      whatHappened: 'Zavorth could not open Home.',
      likelyCause: 'The local runtime, Home, or browser target did not answer safely.',
      nextStep: 'Run the doctor, then retry with a dry-run preview.',
      tryCommand: 'zavorth doctor',
    });

    expect(explanation).toEqual({
      nativeContract: 'ZavorthFailureExplanation/v1',
      kind: 'runtime-not-running',
      severity: 'recoverable',
      title: 'Zavorth could not continue',
      whatHappened: 'Zavorth could not open Home.',
      likelyCause: 'The local runtime, Home, or browser target did not answer safely.',
      nextStep: 'Run the doctor, then retry with a dry-run preview.',
      tryCommand: 'zavorth doctor',
      recoveryHub: 'zavorth doctor',
      stacktraceHiddenByDefault: true,
      debugDetail: null,
    });
  });

  it('projects the blocked-lines GoRenderer shape without an error object', () => {
    const explanation = buildZavorthFailureExplanation({
      kind: 'runtime-not-running',
      whatHappened: 'Zavorth could not reach the local Home.',
      likelyCause: 'The runtime listener did not answer on the expected port.',
      nextStep: 'Use doctor to separate missing setup, port, build, and runtime blockers.',
      tryCommand: 'zavorth doctor',
    });

    expect(explanation).toEqual({
      nativeContract: 'ZavorthFailureExplanation/v1',
      kind: 'runtime-not-running',
      severity: 'recoverable',
      title: 'Zavorth could not continue',
      whatHappened: 'Zavorth could not reach the local Home.',
      likelyCause: 'The runtime listener did not answer on the expected port.',
      nextStep: 'Use doctor to separate missing setup, port, build, and runtime blockers.',
      tryCommand: 'zavorth doctor',
      recoveryHub: 'zavorth doctor',
      stacktraceHiddenByDefault: true,
      debugDetail: null,
    });
  });

  it('keeps the historical per-kind severity for every explicit kind', () => {
    const legacy: Array<[ZavorthFailureKind, ZavorthFailureSeverity]> = [
      ['missing-config', 'recoverable'],
      ['runtime-not-running', 'recoverable'],
      ['provider-not-configured', 'recoverable'],
      ['permission-required', 'blocked'],
      ['policy-blocked', 'blocked'],
      ['timeout', 'recoverable'],
      ['invalid-workspace', 'blocked'],
      ['non-interactive-terminal', 'recoverable'],
      ['unexpected-error', 'error'],
    ];
    const kinds = allZavorthFailureKinds();
    expect(kinds).toHaveLength(legacy.length);
    for (const [kind, severity] of legacy) {
      expect(kinds).toContain(kind);
      expect(buildZavorthFailureExplanation({ kind }).severity).toBe(severity);
    }
  });

  it('lets an explicit severity input win over both tables', () => {
    const explanation = buildZavorthFailureExplanation({
      error: new Error('stdin is not a tty'),
      severity: 'error',
    });
    expect(explanation.kind).toBe('non-interactive-terminal');
    expect(explanation.severity).toBe('error');
  });
});

describe('buildZavorthFailureExplanation — descriptor-derived projection', () => {
  it('derives kind, severity and copy from a provider quota failure', () => {
    const explanation = buildZavorthFailureExplanation({
      error: Object.assign(new Error('provider says no'), { category: 'quota' }),
    });

    // The v1 wire carries exactly the nine historical kinds, so the runtime
    // rate-limit taxon folds onto 'unexpected-error'; the precise situation
    // reaches the user through the descriptor-composed copy.
    expect(explanation.kind).toBe('unexpected-error');
    expect(explanation.severity).toBe('recoverable');
    expect(explanation.title).toBe('Zavorth could not continue');
    expect(explanation.whatHappened).toBe('The billing quota on the provider is used up.');
    expect(explanation.tryCommand).toBe('zavorth providers switch');
    expect(explanation.recoveryHub).toBe('zavorth doctor');
  });

  it('keeps the derived kinds in lockstep with classifyZavorthFailureKind for plain messages', () => {
    const messages = [
      'stdin is not a tty',
      'connect ETIMEDOUT 127.0.0.1:4311',
      'action blocked by safety policy',
      'EACCES: operation not permitted',
      'ECONNREFUSED: runtime listener not running on port',
      'missing config file .env',
      'a totally unknown situation',
    ];
    for (const message of messages) {
      const explanation = buildZavorthFailureExplanation({ error: new Error(message) });
      expect(explanation.kind).toBe(classifyZavorthFailureKind(new Error(message)));
    }
  });

  it('derives blocked severity for a non-interactive terminal failure', () => {
    const explanation = buildZavorthFailureExplanation({ error: new Error('stdin is not a tty') });
    expect(explanation.kind).toBe('non-interactive-terminal');
    expect(explanation.severity).toBe('blocked');
    expect(explanation.whatHappened).toBe('This command needs an interactive terminal.');
    expect(explanation.tryCommand).toBe('zavorth doctor');
  });

  it('honors an explicit descriptor instead of re-classifying the error (L5)', () => {
    const presentation = classifyFailurePresentation({ httpStatus: 503, providerLabel: 'OpenAI' });
    const explanation = buildZavorthFailureExplanation({
      presentation,
      error: new Error('stdin is not a tty'),
    });

    expect(explanation.kind).toBe('unexpected-error');
    expect(explanation.severity).toBe('recoverable');
    expect(explanation.whatHappened).toBe('OpenAI could not serve the request right now.');
    expect(explanation.tryCommand).toBe('zavorth providers switch');
  });

  it('falls back to the recovery hub when the descriptor carries no try command', () => {
    const presentation = classifyFailurePresentation({ httpStatus: 429 });
    const explanation = buildZavorthFailureExplanation({ presentation });
    expect(explanation.tryCommand).toBe('zavorth doctor');
  });
});

describe('buildZavorthFailureExplanation — LEI ZERO', () => {
  it('keeps raw messages and live secrets out of every user-facing field', () => {
    const liveSecret = 'sk-live-secret-value-DO-NOT-LEAK';
    const rawMarker = 'ECONNREFUSED-marker-xyzzy-42';
    const explanation = buildZavorthFailureExplanation({
      error: new Error(`connect ${rawMarker} with key ${liveSecret}`),
      debug: false,
    });

    const userFacing = [
      explanation.title,
      explanation.whatHappened,
      explanation.likelyCause,
      explanation.nextStep,
      explanation.tryCommand,
      explanation.recoveryHub,
    ];
    for (const field of userFacing) {
      expect(field).not.toContain(rawMarker);
      expect(field).not.toContain(liveSecret);
    }
    expect(explanation.debugDetail).toBeNull();
    expect(JSON.stringify(explanation)).not.toContain(liveSecret);
    expect(JSON.stringify(explanation)).not.toContain(rawMarker);
  });
});

describe('renderZavorthFailureExplanation — v1 render format', () => {
  it('renders without the header in the exact title + four-label format', () => {
    const rendered = renderZavorthFailureExplanation(
      buildZavorthFailureExplanation({
        kind: 'runtime-not-running',
        whatHappened: 'Zavorth could not reach the local Home.',
        likelyCause: 'The runtime listener did not answer on the expected port.',
        nextStep: 'Use doctor to separate missing setup, port, build, and runtime blockers.',
        tryCommand: 'zavorth doctor',
      }),
      { includeHeader: false },
    );

    expect(rendered.split('\n')).toEqual([
      'Zavorth could not continue',
      'What happened: Zavorth could not reach the local Home.',
      'Likely cause: The runtime listener did not answer on the expected port.',
      'Next step: Use doctor to separate missing setup, port, build, and runtime blockers.',
      'Try: zavorth doctor',
    ]);
  });

  it('appends the debug detail block only when one exists', () => {
    const quiet = renderZavorthFailureExplanation(
      buildZavorthFailureExplanation({ kind: 'runtime-not-running' }),
      { includeHeader: false },
    );
    expect(quiet).not.toContain('Debug detail');
    expect(quiet.split('\n')).toHaveLength(5);
  });
});
