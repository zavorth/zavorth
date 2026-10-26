import {
  classifyRetry,
  computeRetryDelayMs,
  DEFAULT_RETRY_BUDGETS,
  isWithinRetryBudget,
} from '../../../src/domain/providers/infrastructure/protocols/RetryPolicyEngine.js';
import {
  HostErrorCatalog,
  HostErrorCatalogStore,
} from '../../../src/domain/providers/infrastructure/protocols/HostErrorCatalog.js';

/**
 * Every delay expectation below was derived from the exact formula each call site
 * used before the swap; the engine must reproduce those numbers bit-for-bit.
 */
describe('computeRetryDelayMs characterization of absorbed backoff sites', () => {
  it('UniversalBackgroundTaskPlane: base * multiplier^attempt with no cap', () => {
    expect(computeRetryDelayMs({ baseDelayMs: 100, attempt: 0, multiplier: 2 })).toBe(100);
    expect(computeRetryDelayMs({ baseDelayMs: 100, attempt: 1, multiplier: 2 })).toBe(200);
    expect(computeRetryDelayMs({ baseDelayMs: 100, attempt: 2, multiplier: 2 })).toBe(400);
    expect(computeRetryDelayMs({ baseDelayMs: 150, attempt: 2, multiplier: 3 })).toBe(1350);
  });

  it('ZavorthAgentGateway workflow jobs: clamped to the workflow cap, negative attempts fall to base', () => {
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: -1, maxDelayMs: 60000 })).toBe(1000);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 0, maxDelayMs: 60000 })).toBe(1000);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 4, maxDelayMs: 60000 })).toBe(16000);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 7, maxDelayMs: 60000 })).toBe(60000);
  });

  it('GoalLoopDaemon tick: interval growth capped by maxBackoffMs', () => {
    expect(computeRetryDelayMs({ baseDelayMs: 30000, attempt: 0, maxDelayMs: 3600000 })).toBe(30000);
    expect(computeRetryDelayMs({ baseDelayMs: 30000, attempt: 1, maxDelayMs: 3600000 })).toBe(60000);
    expect(computeRetryDelayMs({ baseDelayMs: 30000, attempt: 3, maxDelayMs: 3600000 })).toBe(240000);
    expect(computeRetryDelayMs({ baseDelayMs: 30000, attempt: 8, maxDelayMs: 3600000 })).toBe(3600000);
  });

  it('zavorthBatchWorker and db backup unlink: linear growth', () => {
    expect(computeRetryDelayMs({ baseDelayMs: 250, attempt: 0, mode: 'linear' })).toBe(250);
    expect(computeRetryDelayMs({ baseDelayMs: 250, attempt: 1, mode: 'linear' })).toBe(500);
    expect(computeRetryDelayMs({ baseDelayMs: 250, attempt: 2, mode: 'linear' })).toBe(750);
    expect(computeRetryDelayMs({ baseDelayMs: 100, attempt: 3, mode: 'linear' })).toBe(400);
  });

  it('tokenHealthCheck: five-minute exponential base', () => {
    expect(computeRetryDelayMs({ baseDelayMs: 300000, attempt: 0 })).toBe(300000);
    expect(computeRetryDelayMs({ baseDelayMs: 300000, attempt: 1 })).toBe(600000);
    expect(computeRetryDelayMs({ baseDelayMs: 300000, attempt: 2 })).toBe(1200000);
  });

  it('IMAP reconnect, webhook dispatch, Home Assistant, cloud sync: capped exponentials', () => {
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 4, maxDelayMs: 30000 })).toBe(16000);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 5, maxDelayMs: 30000 })).toBe(30000);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 0 })).toBe(1000);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 3 })).toBe(8000);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 8, maxDelayMs: 300000 })).toBe(256000);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 9, maxDelayMs: 300000 })).toBe(300000);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 1, maxDelayMs: 10000 })).toBe(2000);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 4, maxDelayMs: 10000 })).toBe(10000);
  });

  it('LiveUserProviderHarness: schedule ladder with Retry-After precedence', () => {
    const ladder = [2000, 5000, 12000];
    expect(computeRetryDelayMs({ scheduleMs: ladder, attempt: 0 })).toBe(2000);
    expect(computeRetryDelayMs({ scheduleMs: ladder, attempt: 1 })).toBe(5000);
    expect(computeRetryDelayMs({ scheduleMs: ladder, attempt: 2 })).toBe(12000);
    expect(computeRetryDelayMs({ scheduleMs: ladder, attempt: 9 })).toBe(12000);
    expect(computeRetryDelayMs({ scheduleMs: ladder, attempt: 1, retryAfterMs: 9000 })).toBe(9000);
    expect(computeRetryDelayMs({ scheduleMs: ladder, attempt: 1, retryAfterMs: 0 })).toBe(5000);
  });

  it('RetryService delegation: fractional multiplier capped by maxDelayMs', () => {
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 0, multiplier: 1.5, maxDelayMs: 5000 })).toBe(1000);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 1, multiplier: 1.5, maxDelayMs: 5000 })).toBe(1500);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 2, multiplier: 1.5, maxDelayMs: 5000 })).toBe(2250);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 3, multiplier: 1.5, maxDelayMs: 5000 })).toBe(3375);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 4, multiplier: 1.5, maxDelayMs: 5000 })).toBe(5000);
  });

  it('positive Retry-After wins over any computed delay', () => {
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 5, retryAfterMs: 500 })).toBe(500);
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 0, retryAfterMs: 0 })).toBe(1000);
  });

  it('jitter is only applied when a ratio and random source are provided', () => {
    expect(computeRetryDelayMs({ baseDelayMs: 1000, attempt: 2 })).toBe(4000);
    expect(
      computeRetryDelayMs({ baseDelayMs: 1000, attempt: 2, jitterRatio: 0.2, random: () => 0.25 }),
    ).toBe(3600);
    expect(
      computeRetryDelayMs({ baseDelayMs: 1000, attempt: 2, jitterRatio: 0.2, random: () => 1 }),
    ).toBe(4800);
  });
});

describe('classifyRetry precedence matrix', () => {
  const hostCatalog = HostErrorCatalog.fromData({
    rules: [
      { id: 'demo-host-400-bounded', providerId: 'demo-host', httpStatus: 400, retryClass: 'bounded' },
    ],
  });

  it('user abort beats host rules, overflow, and retryable statuses', () => {
    expect(classifyRetry({ aborted: true, httpStatus: 503, providerId: 'demo-host' }, hostCatalog!))
      .toEqual({ retryClass: 'terminal', reason: 'user_abort' });
  });

  it('real context overflow is terminal even when the status looks retryable', () => {
    expect(classifyRetry({ contextOverflow: true, httpStatus: 503 }))
      .toEqual({ retryClass: 'terminal', reason: 'context_overflow' });
  });

  it('a host bounded rule outranks the generic 400 terminal rule', () => {
    expect(classifyRetry({ providerId: 'demo-host', httpStatus: 400 }, hostCatalog!)).toEqual({
      retryClass: 'bounded',
      reason: 'host_rule',
      matchedRuleId: 'demo-host-400-bounded',
    });
  });

  it('the same status on another provider keeps the generic classification', () => {
    expect(classifyRetry({ providerId: 'other-provider', httpStatus: 400 }, hostCatalog!))
      .toEqual({ retryClass: 'terminal', reason: 'status_rule' });
  });

  it('401 unmatched by host rules is terminal', () => {
    expect(classifyRetry({ httpStatus: 401 })).toEqual({ retryClass: 'terminal', reason: 'status_rule' });
  });

  it('503 and 429 are persistent', () => {
    expect(classifyRetry({ httpStatus: 503 })).toEqual({ retryClass: 'persistent', reason: 'status_rule' });
    expect(classifyRetry({ httpStatus: 429 })).toEqual({ retryClass: 'persistent', reason: 'status_rule' });
  });

  it('network errno codes are persistent when no HTTP status exists', () => {
    expect(classifyRetry({ errorCode: 'ECONNRESET' }))
      .toEqual({ retryClass: 'persistent', reason: 'network_error' });
    expect(classifyRetry({ errorCode: 'ETIMEDOUT' }))
      .toEqual({ retryClass: 'persistent', reason: 'network_error' });
  });

  it('unclassified failures default to terminal', () => {
    expect(classifyRetry({ errorCode: 'ENOENT' })).toEqual({ retryClass: 'terminal', reason: 'unclassified' });
    expect(classifyRetry({})).toEqual({ retryClass: 'terminal', reason: 'unclassified' });
  });
});

describe('HostErrorCatalog fail-closed data swap', () => {
  it('accepts valid rule data', () => {
    const catalog = HostErrorCatalog.fromData({
      rules: [{ id: 'r1', providerId: 'p1', httpStatus: 429, retryClass: 'bounded' }],
    });
    expect(catalog).not.toBeNull();
    expect(catalog!.size).toBe(1);
    expect(catalog!.match({ providerId: 'p1', httpStatus: 429 })?.id).toBe('r1');
  });

  it('rejects malformed rule data', () => {
    expect(HostErrorCatalog.fromData({
      rules: [{ id: 'r1', providerId: 'p1', httpStatus: 400, retryClass: 'nope' }],
    })).toBeNull();
    expect(HostErrorCatalog.fromData({
      rules: [{ providerId: 'p1', httpStatus: 400, retryClass: 'bounded' }],
    })).toBeNull();
    expect(HostErrorCatalog.fromData({
      rules: [{ id: 'r1', providerId: 'p1', retryClass: 'bounded' }],
    })).toBeNull();
    expect(HostErrorCatalog.fromData({ rules: 'garbage' })).toBeNull();
  });

  it('store.replace keeps the previous snapshot when the new data is invalid', () => {
    const store = new HostErrorCatalogStore();
    expect(store.replace({
      rules: [{ id: 'r1', providerId: 'p1', httpStatus: 429, retryClass: 'bounded' }],
    })).toBe(true);
    expect(store.replace({ rules: [{ id: 'r2', retryClass: 'bounded' }] })).toBe(false);
    expect(store.get().size).toBe(1);
    expect(store.get().match({ providerId: 'p1', httpStatus: 429 })?.id).toBe('r1');
  });

  it('empty catalog never matches', () => {
    expect(HostErrorCatalog.empty().match({ providerId: 'p1', httpStatus: 429 })).toBeNull();
  });
});

describe('retry budgets per class', () => {
  it('terminal failures never retry', () => {
    expect(isWithinRetryBudget('terminal', 0)).toBe(false);
  });

  it('bounded failures retry within the default budget', () => {
    expect(isWithinRetryBudget('bounded', DEFAULT_RETRY_BUDGETS.bounded - 1)).toBe(true);
    expect(isWithinRetryBudget('bounded', DEFAULT_RETRY_BUDGETS.bounded)).toBe(false);
  });

  it('persistent failures retry within the default budget', () => {
    expect(isWithinRetryBudget('persistent', DEFAULT_RETRY_BUDGETS.persistent - 1)).toBe(true);
    expect(isWithinRetryBudget('persistent', DEFAULT_RETRY_BUDGETS.persistent)).toBe(false);
  });

  it('callers may override budgets per surface', () => {
    expect(isWithinRetryBudget('persistent', 1, { persistent: 2 })).toBe(true);
    expect(isWithinRetryBudget('persistent', 2, { persistent: 2 })).toBe(false);
  });

  it('default budgets are terminal=0, bounded=3, persistent=8', () => {
    expect(DEFAULT_RETRY_BUDGETS).toEqual({ terminal: 0, bounded: 3, persistent: 8 });
  });
});
