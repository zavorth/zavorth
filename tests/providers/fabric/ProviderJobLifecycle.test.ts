import { describe, it, expect } from '@jest/globals';
import {
  ProviderJobError,
  runProviderJob,
} from '../../../src/domain/providers/infrastructure/fabric/ProviderJobLifecycle.js';
import type {
  ProviderJobAdapter,
  ProviderJobSnapshot,
  ProviderJobSubmission,
  ProviderJobSubmitInput,
} from '../../../src/domain/providers/infrastructure/fabric/ProviderJobLifecycle.js';

interface FakeJobAdapter extends ProviderJobAdapter {
  submissions: ProviderJobSubmitInput[];
  cancelled: string[];
  pollCount: number;
}

type SnapshotPlan = ProviderJobSnapshot[] | ((jobId: string, index: number) => ProviderJobSnapshot);

function makeJobAdapter(
  options: {
    submit?: (input: ProviderJobSubmitInput) => Promise<ProviderJobSubmission>;
    snapshots?: SnapshotPlan;
  } = {},
): FakeJobAdapter {
  const state = { pollCount: 0 };
  const adapter: FakeJobAdapter = {
    providerId: 'fake-provider',
    submissions: [],
    cancelled: [],
    get pollCount() {
      return state.pollCount;
    },
    async submitJob(input: ProviderJobSubmitInput): Promise<ProviderJobSubmission> {
      adapter.submissions.push(input);
      if (options.submit) {
        return options.submit(input);
      }
      return { jobId: 'job-1' };
    },
    async pollStatus(jobId: string): Promise<ProviderJobSnapshot> {
      const index = state.pollCount;
      state.pollCount += 1;
      const plan: SnapshotPlan = options.snapshots ?? [{ state: 'succeeded', output: 'done' }];
      if (typeof plan === 'function') {
        return plan(jobId, index);
      }
      return plan[Math.min(index, plan.length - 1)] ?? { state: 'unknown' };
    },
    async cancelJob(jobId: string): Promise<void> {
      adapter.cancelled.push(jobId);
    },
  };
  return adapter;
}

function makeClock(): {
  sleeps: number[];
  now: () => number;
  sleepMs: (ms: number) => Promise<void>;
} {
  const sleeps: number[] = [];
  let current = 0;
  return {
    sleeps,
    now: () => current,
    async sleepMs(ms: number) {
      sleeps.push(ms);
      current += ms;
    },
  };
}

async function expectJobError(promise: Promise<unknown>): Promise<ProviderJobError> {
  try {
    await promise;
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(ProviderJobError);
    return error as ProviderJobError;
  }
  throw new Error('Expected a ProviderJobError but the run succeeded.');
}

describe('runProviderJob', () => {
  it('returns immediately when submit answers with the finished artifact', async () => {
    const adapter = makeJobAdapter({
      submit: async () => ({ jobId: 'job-immediate', immediateOutput: { data: 'ready' } }),
    });

    const result = await runProviderJob(
      adapter,
      { prompt: 'a short clip' },
      { sleepMs: async () => {} },
    );

    expect(result.state).toBe('succeeded');
    expect(result.jobId).toBe('job-immediate');
    expect(result.output).toEqual({ data: 'ready' });
    expect(result.polls).toBe(0);
    expect(adapter.pollCount).toBe(0);
    expect(adapter.cancelled).toHaveLength(0);
  });

  it('polls with exponentially growing backoff until the job succeeds', async () => {
    const adapter = makeJobAdapter({
      snapshots: [
        { state: 'running' },
        { state: 'running' },
        { state: 'succeeded', output: { url: 'https://cdn.example.test/clip.mp4' } },
      ],
    });
    const clock = makeClock();

    const result = await runProviderJob(
      adapter,
      { prompt: 'a short clip', modality: 'video' },
      { initialDelayMs: 10, now: clock.now, sleepMs: clock.sleepMs },
    );

    expect(result.state).toBe('succeeded');
    expect(result.polls).toBe(3);
    expect(result.output).toEqual({ url: 'https://cdn.example.test/clip.mp4' });
    expect(clock.sleeps).toEqual([10, 20]);
    expect(adapter.cancelled).toHaveLength(0);
  });

  it('caps the backoff delay at maxDelayMs', async () => {
    const adapter = makeJobAdapter({
      snapshots: [
        { state: 'running' },
        { state: 'running' },
        { state: 'running' },
        { state: 'running' },
        { state: 'succeeded', output: 'done' },
      ],
    });
    const clock = makeClock();

    const result = await runProviderJob(
      adapter,
      { prompt: 'a longer clip' },
      {
        initialDelayMs: 10,
        maxDelayMs: 25,
        backoffMultiplier: 10,
        now: clock.now,
        sleepMs: clock.sleepMs,
      },
    );

    expect(result.polls).toBe(5);
    expect(clock.sleeps).toEqual([10, 25, 25, 25]);
  });

  it('fails the run when the provider reports a failed job', async () => {
    const adapter = makeJobAdapter({
      snapshots: [{ state: 'running' }, { state: 'failed', detail: 'renderer exploded' }],
    });

    const error = await expectJobError(
      runProviderJob(adapter, { prompt: 'x' }, { sleepMs: async () => {} }),
    );

    expect(error.code).toBe('JOB_FAILED');
    expect(error.jobId).toBe('job-1');
    expect(error.message).toContain('renderer exploded');
    expect(adapter.cancelled).toHaveLength(0);
  });

  it('fails the run when the provider reports a cancelled job', async () => {
    const adapter = makeJobAdapter({ snapshots: [{ state: 'cancelled' }] });

    const error = await expectJobError(
      runProviderJob(adapter, { prompt: 'x' }, { sleepMs: async () => {} }),
    );

    expect(error.code).toBe('JOB_CANCELLED');
    expect(adapter.cancelled).toHaveLength(0);
  });

  it('cancels the provider job when the caller signal is aborted', async () => {
    const adapter = makeJobAdapter({ snapshots: [{ state: 'running' }] });
    const controller = new AbortController();
    controller.abort();

    const error = await expectJobError(
      runProviderJob(
        adapter,
        { prompt: 'x' },
        { signal: controller.signal, sleepMs: async () => {} },
      ),
    );

    expect(error.code).toBe('JOB_CANCELLED');
    expect(error.message).toContain('cancelled by the caller');
    expect(adapter.cancelled).toEqual(['job-1']);
  });

  it('swallows cancellation failures while aborting', async () => {
    const adapter = makeJobAdapter({ snapshots: [{ state: 'running' }] });
    adapter.cancelJob = async () => {
      throw new Error('cancel endpoint unreachable');
    };
    const controller = new AbortController();
    controller.abort();

    const error = await expectJobError(
      runProviderJob(
        adapter,
        { prompt: 'x' },
        { signal: controller.signal, sleepMs: async () => {} },
      ),
    );

    expect(error.code).toBe('JOB_CANCELLED');
  });

  it('enforces the wall-clock timeout between polls and cancels the job', async () => {
    const adapter = makeJobAdapter({ snapshots: [{ state: 'running' }] });
    const clock = makeClock();

    const error = await expectJobError(
      runProviderJob(
        adapter,
        { prompt: 'x' },
        { initialDelayMs: 10, timeoutMs: 15, now: clock.now, sleepMs: clock.sleepMs },
      ),
    );

    expect(error.code).toBe('JOB_TIMEOUT');
    expect(error.message).toContain('did not complete within 15ms');
    expect(clock.sleeps).toEqual([10, 20]);
    expect(adapter.cancelled).toEqual(['job-1']);
  });

  it('stops after maxPolls and cancels the still-running job', async () => {
    const adapter = makeJobAdapter({ snapshots: [{ state: 'running' }] });
    const clock = makeClock();

    const error = await expectJobError(
      runProviderJob(
        adapter,
        { prompt: 'x' },
        { maxPolls: 2, initialDelayMs: 10, now: clock.now, sleepMs: clock.sleepMs },
      ),
    );

    expect(error.code).toBe('JOB_TIMEOUT');
    expect(error.message).toContain('did not complete after 2 poll(s)');
    expect(adapter.pollCount).toBe(2);
    expect(clock.sleeps).toEqual([10]);
    expect(adapter.cancelled).toEqual(['job-1']);
  });
});
