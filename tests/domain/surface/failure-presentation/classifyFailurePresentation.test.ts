import { describe, it, expect, afterEach } from '@jest/globals';

import {
  classifyFailurePresentation,
  failurePresentationPolicy,
  operationalKindFromMessage,
} from '../../../../src/domain/surface/application/failure-presentation/classifyFailurePresentation.js';
import {
  RuntimeModelFailureError,
  RUNTIME_FAILURE_TAXONOMY_CONTRACT_VERSION,
  type RuntimeModelFailure,
} from '../../../../src/contracts/runtime/model/RuntimeFailureTaxonomy.js';
import {
  FAILURE_PRESENTATION_CONTRACT_VERSION,
  type FailurePresentation,
} from '../../../../src/contracts/surface/FailurePresentationContract.js';

const LIVE_SECRET = 'live-secret-value-DO-NOT-LEAK';
const SECRET_ENV_NAME = 'ZAVORTH_U1_TEST_FAKE_KEY';

afterEach(() => {
  delete process.env[SECRET_ENV_NAME];
});

function runtimeFailure(overrides: Partial<RuntimeModelFailure> = {}): RuntimeModelFailure {
  return {
    failureClass: 'rate_limited',
    message: 'provider rate limit reached',
    providerId: 'OpenAI',
    modelId: 'gpt-test',
    protocol: 'openai_compatible',
    httpStatus: 429,
    contractVersion: RUNTIME_FAILURE_TAXONOMY_CONTRACT_VERSION,
    ...overrides,
  };
}

function errorWith(props: Record<string, unknown>, message = 'request failed'): Error {
  return Object.assign(new Error(message), props);
}

describe('classifyFailurePresentation — taxonomy convergence', () => {
  it('uses the runtime failure class carried by RuntimeModelFailureError', () => {
    const error = new RuntimeModelFailureError(runtimeFailure({ failureClass: 'authentication', httpStatus: 401 }));
    const presentation = classifyFailurePresentation({ error });
    expect(presentation.taxon).toEqual({ class: 'authentication', code: 'auth' });
  });

  it('refines rate_limited with HTTP 402 into the quota_exhausted code', () => {
    const presentation = classifyFailurePresentation({
      failure: runtimeFailure({ failureClass: 'rate_limited', httpStatus: 402 }),
    });
    expect(presentation.taxon).toEqual({ class: 'rate_limited', code: 'quota_exhausted' });
  });

  it('presents a live-runtime 402 as quota_exhausted even when the canonical class is invalid_request (gate U1 L1)', () => {
    // The canonical classifier maps 402 → invalid_request; the presentation
    // layer must still show billing guidance (topUpBilling), not editMessage
    // advice, so the live-runtime path matches the raw-status path.
    const presentation = classifyFailurePresentation({
      failure: runtimeFailure({ failureClass: 'invalid_request', httpStatus: 402 }),
    });
    expect(presentation.taxon).toEqual({ class: 'rate_limited', code: 'quota_exhausted' });
    expect(presentation.recovery).toEqual(['topUpBilling', 'switchProvider']);
    expect(presentation.retryable).toBe(false);
  });

  it('converges a runtime network failure with a timeout message onto network/timeout', () => {
    const presentation = classifyFailurePresentation({
      failure: runtimeFailure({ failureClass: 'network', httpStatus: undefined, message: 'connect timed out' }),
    });
    expect(presentation.taxon).toEqual({ class: 'network', code: 'timeout' });
  });

  it('keeps the default runtime code for classes without a finer signal', () => {
    const cases: Array<[RuntimeModelFailure['failureClass'], string]> = [
      ['authentication', 'auth'],
      ['authorization', 'authorization'],
      ['not_found', 'model_not_found'],
      ['rate_limited', 'rate_limit'],
      ['invalid_request', 'invalid_request'],
      ['provider_unavailable', 'overloaded'],
      ['network', 'network'],
      ['malformed_response', 'malformed_response'],
      ['aborted', 'aborted'],
      ['unknown', 'unknown'],
    ];
    for (const [failureClass, code] of cases) {
      const presentation = classifyFailurePresentation({ failure: runtimeFailure({ failureClass }) });
      expect(presentation.taxon).toEqual({ class: failureClass, code });
    }
  });

  it('maps provider adapter categories through PROVIDER_FAILURE_TAXON_MAP', () => {
    const cases: Array<[string, { class: string; code: string }]> = [
      ['auth', { class: 'authentication', code: 'auth' }],
      ['quota', { class: 'rate_limited', code: 'quota_exhausted' }],
      ['rate_limit', { class: 'rate_limited', code: 'rate_limit' }],
      ['model_not_found', { class: 'not_found', code: 'model_not_found' }],
      ['overloaded', { class: 'provider_unavailable', code: 'overloaded' }],
      ['timeout', { class: 'network', code: 'timeout' }],
      ['network', { class: 'network', code: 'network' }],
      ['invalid_request', { class: 'invalid_request', code: 'invalid_request' }],
      ['content_policy', { class: 'invalid_request', code: 'content_policy' }],
      ['unknown', { class: 'unknown', code: 'unknown' }],
    ];
    for (const [category, taxon] of cases) {
      const presentation = classifyFailurePresentation({ error: errorWith({ category }) });
      expect(presentation.taxon).toEqual(taxon);
    }
  });

  it('classifies structural HTTP statuses onto the canonical taxon', () => {
    const cases: Array<[number, { class: string; code: string }]> = [
      [401, { class: 'authentication', code: 'auth' }],
      [403, { class: 'authorization', code: 'authorization' }],
      [402, { class: 'rate_limited', code: 'quota_exhausted' }],
      [404, { class: 'not_found', code: 'model_not_found' }],
      [429, { class: 'rate_limited', code: 'rate_limit' }],
      [503, { class: 'provider_unavailable', code: 'overloaded' }],
      [400, { class: 'invalid_request', code: 'invalid_request' }],
      [422, { class: 'invalid_request', code: 'invalid_request' }],
    ];
    for (const [httpStatus, taxon] of cases) {
      expect(classifyFailurePresentation({ httpStatus }).taxon).toEqual(taxon);
    }
  });

  it('reads the HTTP status from the error object itself', () => {
    const presentation = classifyFailurePresentation({ error: errorWith({ status: 403 }) });
    expect(presentation.taxon).toEqual({ class: 'authorization', code: 'authorization' });
  });

  it('falls back to the operational heuristics as a last resort', () => {
    expect(classifyFailurePresentation({ error: new Error('stdin is not available') }).taxon).toEqual({
      class: 'operational',
      code: 'non_interactive_terminal',
    });
    expect(classifyFailurePresentation({ error: new Error('the listener is not running') }).taxon).toEqual({
      class: 'operational',
      code: 'runtime_not_running',
    });
    expect(classifyFailurePresentation({ error: new Error('.env config missing') }).taxon).toEqual({
      class: 'operational',
      code: 'missing_config',
    });
    expect(classifyFailurePresentation({ error: new Error('a mystery failure') }).taxon).toEqual({
      class: 'operational',
      code: 'unexpected',
    });
  });

  it('converges the CLI timeout heuristic onto the runtime network class', () => {
    expect(classifyFailurePresentation({ error: new Error('connect ETIMEDOUT 127.0.0.1:4311') }).taxon).toEqual({
      class: 'network',
      code: 'timeout',
    });
  });

  it('prefers the runtime failure over the provider category, and the category over raw status', () => {
    const failureFirst = classifyFailurePresentation({
      failure: runtimeFailure({ failureClass: 'network', httpStatus: undefined }),
      error: errorWith({ category: 'auth', status: 404 }),
    });
    expect(failureFirst.taxon).toEqual({ class: 'network', code: 'network' });

    const categoryFirst = classifyFailurePresentation({ error: errorWith({ category: 'auth', status: 404 }) });
    expect(categoryFirst.taxon).toEqual({ class: 'authentication', code: 'auth' });
  });
});

describe('classifyFailurePresentation — policy table', () => {
  it('derives severity, retryable and recovery from the taxon deterministically', () => {
    const cases: Array<
      [{ class: string; code: string }, FailurePresentation['severity'], boolean, string[]]
    > = [
      [{ class: 'authentication', code: 'auth' }, 'blocked', false, ['runSetup', 'checkConfig']],
      [{ class: 'authorization', code: 'authorization' }, 'blocked', false, ['runSetup', 'checkConfig']],
      [{ class: 'not_found', code: 'model_not_found' }, 'blocked', false, ['switchProvider', 'checkConfig']],
      [{ class: 'rate_limited', code: 'rate_limit' }, 'recoverable', true, ['retry']],
      [{ class: 'rate_limited', code: 'quota_exhausted' }, 'recoverable', false, ['topUpBilling', 'switchProvider']],
      [{ class: 'invalid_request', code: 'invalid_request' }, 'blocked', false, ['editMessage']],
      [{ class: 'invalid_request', code: 'content_policy' }, 'blocked', false, ['editMessage']],
      [{ class: 'provider_unavailable', code: 'overloaded' }, 'recoverable', true, ['retry', 'switchProvider', 'runDoctor']],
      [{ class: 'network', code: 'network' }, 'recoverable', true, ['retry']],
      [{ class: 'network', code: 'timeout' }, 'recoverable', true, ['retry']],
      [{ class: 'malformed_response', code: 'malformed_response' }, 'error', true, ['retry']],
      [{ class: 'aborted', code: 'aborted' }, 'recoverable', true, ['retry']],
      [{ class: 'unknown', code: 'unknown' }, 'error', false, ['runDoctor']],
      [{ class: 'operational', code: 'missing_config' }, 'blocked', false, ['runSetup', 'checkConfig']],
      [{ class: 'operational', code: 'runtime_not_running' }, 'blocked', false, ['runDoctor']],
      [{ class: 'operational', code: 'provider_not_configured' }, 'blocked', false, ['runSetup', 'switchProvider']],
      [{ class: 'operational', code: 'permission_required' }, 'blocked', false, ['checkConfig']],
      [{ class: 'operational', code: 'policy_blocked' }, 'blocked', false, ['checkConfig']],
      [{ class: 'operational', code: 'invalid_workspace' }, 'blocked', false, ['runSetup']],
      [{ class: 'operational', code: 'non_interactive_terminal' }, 'blocked', false, ['runDoctor']],
      [{ class: 'operational', code: 'unexpected' }, 'error', false, ['runDoctor']],
    ];
    for (const [taxon, severity, retryable, recovery] of cases) {
      expect(failurePresentationPolicy(
        taxon.class as Parameters<typeof failurePresentationPolicy>[0],
        taxon.code,
      )).toEqual({ severity, retryable, recovery });
    }
  });

  it('attaches the table policy to composed presentations', () => {
    const quota = classifyFailurePresentation({ httpStatus: 402 });
    expect(quota.severity).toBe('recoverable');
    expect(quota.retryable).toBe(false);
    expect(quota.recovery).toEqual(['topUpBilling', 'switchProvider']);

    const auth = classifyFailurePresentation({ httpStatus: 401 });
    expect(auth.severity).toBe('blocked');
    expect(auth.retryable).toBe(false);
    expect(auth.recovery).toEqual(['runSetup', 'checkConfig']);

    const unexpected = classifyFailurePresentation({ error: new Error('a mystery failure') });
    expect(unexpected.taxon).toEqual({ class: 'operational', code: 'unexpected' });
    expect(unexpected.severity).toBe('error');
    expect(unexpected.retryable).toBe(false);
    expect(unexpected.recovery).toEqual(['runDoctor']);
  });

  it('exposes the pure heuristic kinds for CLI delegation', () => {
    expect(operationalKindFromMessage('STDIN IS NOT A TTY')).toBe('non_interactive_terminal');
    expect(operationalKindFromMessage('Operation Timed Out')).toBe('timeout');
    expect(operationalKindFromMessage('denied by policy')).toBe('policy_blocked');
    expect(operationalKindFromMessage('EACCES permission required')).toBe('permission_required');
    expect(operationalKindFromMessage('no api key credential')).toBe('provider_not_configured');
    expect(operationalKindFromMessage('ZavorthControl host refused')).toBe('runtime_not_running');
    expect(operationalKindFromMessage('invalid cwd outside project root')).toBe('invalid_workspace');
    expect(operationalKindFromMessage('missing .env')).toBe('missing_config');
    expect(operationalKindFromMessage('nothing matches')).toBe('unexpected');
  });
});

describe('classifyFailurePresentation — resetsAt', () => {
  it('computes an ISO resetsAt for rate limits that carry a retry window', () => {
    const before = Date.now();
    const presentation = classifyFailurePresentation({
      error: errorWith({ retryAfterMs: 30_000 }, 'too many requests'),
      httpStatus: 429,
    });
    const resetsAt = presentation.resetsAt;
    expect(resetsAt).toBeDefined();
    const resetsAtMs = new Date(resetsAt as string).getTime();
    expect(resetsAtMs).toBeGreaterThanOrEqual(before + 29_000);
    expect(resetsAtMs).toBeLessThanOrEqual(Date.now() + 31_000);
  });

  it('never sets resetsAt outside the rate_limited class', () => {
    const presentation = classifyFailurePresentation({
      error: errorWith({ retryAfterMs: 30_000 }),
      httpStatus: 503,
    });
    expect(presentation.resetsAt).toBeUndefined();
  });
});

describe('classifyFailurePresentation — LEI ZERO and rawCapped', () => {
  it('never lets a live secret value reach rawCapped (explicit candidate)', () => {
    const presentation = classifyFailurePresentation({
      error: new Error(`billing rejected token ${LIVE_SECRET}`),
      secretCandidates: [LIVE_SECRET],
    });
    expect(presentation.rawCapped).toBeDefined();
    expect(presentation.rawCapped).not.toContain(LIVE_SECRET);
  });

  it('masks the live value resolved from the apiKeyEnv NAME (never prints it)', () => {
    process.env[SECRET_ENV_NAME] = LIVE_SECRET;
    const presentation = classifyFailurePresentation({
      error: new Error(`request rejected for api_key=${LIVE_SECRET}`),
      apiKeyEnv: SECRET_ENV_NAME,
    });
    expect(presentation.apiKeyEnv).toBe(SECRET_ENV_NAME);
    expect(presentation.rawCapped).not.toContain(LIVE_SECRET);
  });

  it('masks key-shaped secrets without any candidate list', () => {
    const presentation = classifyFailurePresentation({
      error: new Error(`connect failed with key sk-${LIVE_SECRET}`),
    });
    expect(presentation.rawCapped).not.toContain(LIVE_SECRET);
  });

  it('caps rawCapped at 300 characters on a single line', () => {
    // Spaces keep the long message from looking like an opaque secret blob,
    // which the redactor would rightly collapse to a mask.
    const long = 'request detail segment '.repeat(26);
    const presentation = classifyFailurePresentation({ error: new Error(long) });
    expect(presentation.rawCapped).toHaveLength(300);

    const multiline = classifyFailurePresentation({
      error: new Error('first line of the failure\nsecond line that must not surface'),
    });
    expect(multiline.rawCapped).toBe('first line of the failure');
    expect(multiline.rawCapped).not.toContain('\n');
  });

  it('generates a reference only when rawCapped exists', () => {
    const withRaw = classifyFailurePresentation({ error: new Error('something broke') });
    expect(withRaw.rawCapped).toBe('something broke');
    expect(withRaw.reference).toMatch(/^err_[0-9a-f]{8}$/);

    const withoutRaw = classifyFailurePresentation({});
    expect(withoutRaw.rawCapped).toBeUndefined();
    expect(withoutRaw.reference).toBeUndefined();
  });

  it('stamps every presentation with the wire contract version', () => {
    const presentations = [
      classifyFailurePresentation({ httpStatus: 401 }),
      classifyFailurePresentation({ failure: runtimeFailure() }),
      classifyFailurePresentation({ error: errorWith({ category: 'quota' }) }),
      classifyFailurePresentation({ error: new Error('stdin is not a tty') }),
      classifyFailurePresentation({}),
    ];
    for (const presentation of presentations) {
      expect(presentation.contractVersion).toBe(FAILURE_PRESENTATION_CONTRACT_VERSION);
    }
  });
});
