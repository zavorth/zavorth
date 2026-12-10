/**
 * Asynchronous job lifecycle shared by every `delivery: 'job'` adapter.
 *
 * Video and long-audio providers expose submit/poll/cancel instead of a single
 * response. This module defines that protocol once — with exponential backoff,
 * a hard timeout and cancellation — so adapters only translate wire formats and
 * never reimplement scheduling.
 */

import type { FabricModality } from './AdapterFabricContract.js';
import { logger } from '../../../../logger.js';

export type ProviderJobState =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'unknown';

export interface ProviderJobSubmitInput {
  prompt: string;
  modality?: FabricModality;
  modelId?: string | null;
  sizeHint?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface ProviderJobSubmission {
  jobId: string;
  /**
   * Some providers answer the submit call with the finished artifact. When set,
   * the runner returns immediately without polling.
   */
  immediateOutput?: unknown;
}

export interface ProviderJobSnapshot {
  state: ProviderJobState;
  detail?: string | null;
  output?: unknown;
}

export interface ProviderJobAdapter {
  readonly providerId: string;
  submitJob(input: ProviderJobSubmitInput): Promise<ProviderJobSubmission>;
  pollStatus(jobId: string): Promise<ProviderJobSnapshot>;
  cancelJob(jobId: string): Promise<void>;
}

export interface ProviderJobRunOptions {
  /** Maximum number of status polls before the run is considered timed out. */
  maxPolls?: number;
  /** First backoff delay; subsequent delays grow by `backoffMultiplier`. */
  initialDelayMs?: number;
  /** Upper bound for a single backoff delay. */
  maxDelayMs?: number;
  backoffMultiplier?: number;
  /** Wall-clock budget for the whole run, including submit and polls. */
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Injectable clock and sleeper so tests stay deterministic. */
  now?: () => number;
  sleepMs?: (ms: number) => Promise<void>;
}

export interface ProviderJobRunResult {
  jobId: string;
  state: 'succeeded';
  output: unknown;
  polls: number;
  elapsedMs: number;
}

export class ProviderJobError extends Error {
  public readonly code: 'JOB_TIMEOUT' | 'JOB_FAILED' | 'JOB_CANCELLED';
  public readonly jobId: string | null;

  constructor(code: ProviderJobError['code'], jobId: string | null, message: string) {
    super(message);
    this.name = 'ProviderJobError';
    this.code = code;
    this.jobId = jobId;
  }
}

const DEFAULTS = {
  maxPolls: 20,
  initialDelayMs: 500,
  maxDelayMs: 8_000,
  backoffMultiplier: 2,
  timeoutMs: 120_000,
};

/**
 * Submit a job and follow it to completion.
 *
 * - backoff grows exponentially up to `maxDelayMs`;
 * - the timeout is enforced before every poll and cancels the provider job;
 * - `failed` and `cancelled` states stop the run immediately;
 * - a caller abort signal also cancels the provider job.
 */
export async function runProviderJob(
  adapter: ProviderJobAdapter,
  input: ProviderJobSubmitInput,
  options: ProviderJobRunOptions = {},
): Promise<ProviderJobRunResult> {
  const maxPolls = options.maxPolls ?? DEFAULTS.maxPolls;
  const initialDelayMs = options.initialDelayMs ?? DEFAULTS.initialDelayMs;
  const maxDelayMs = options.maxDelayMs ?? DEFAULTS.maxDelayMs;
  const multiplier = options.backoffMultiplier ?? DEFAULTS.backoffMultiplier;
  const timeoutMs = options.timeoutMs ?? DEFAULTS.timeoutMs;
  const now = options.now ?? Date.now;
  const sleep = options.sleepMs ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const startedAt = now();

  const submission = await adapter.submitJob(input);
  if (submission.immediateOutput !== undefined) {
    return {
      jobId: submission.jobId,
      state: 'succeeded',
      output: submission.immediateOutput,
      polls: 0,
      elapsedMs: now() - startedAt,
    };
  }

  const jobId = submission.jobId;
  let delay = initialDelayMs;

  for (let pollIndex = 0; pollIndex < maxPolls; pollIndex += 1) {
    if (options.signal?.aborted) {
      await cancelQuietly(adapter, jobId);
      throw new ProviderJobError('JOB_CANCELLED', jobId, `Job "${jobId}" was cancelled by the caller.`);
    }
    if (now() - startedAt >= timeoutMs) {
      await cancelQuietly(adapter, jobId);
      throw new ProviderJobError(
        'JOB_TIMEOUT',
        jobId,
        `Job "${jobId}" did not complete within ${timeoutMs}ms.`,
      );
    }

    if (pollIndex > 0 && delay > 0) {
      await sleep(delay);
      delay = Math.min(delay * multiplier, maxDelayMs);
    }

    const snapshot = await adapter.pollStatus(jobId);
    if (snapshot.state === 'succeeded') {
      return {
        jobId,
        state: 'succeeded',
        output: snapshot.output,
        polls: pollIndex + 1,
        elapsedMs: now() - startedAt,
      };
    }
    if (snapshot.state === 'failed') {
      throw new ProviderJobError(
        'JOB_FAILED',
        jobId,
        `Job "${jobId}" failed${snapshot.detail ? `: ${snapshot.detail}` : '.'}`,
      );
    }
    if (snapshot.state === 'cancelled') {
      throw new ProviderJobError('JOB_CANCELLED', jobId, `Job "${jobId}" was cancelled by the provider.`);
    }
  }

  await cancelQuietly(adapter, jobId);
  throw new ProviderJobError(
    'JOB_TIMEOUT',
    jobId,
    `Job "${jobId}" did not complete after ${maxPolls} poll(s).`,
  );
}

async function cancelQuietly(adapter: ProviderJobAdapter, jobId: string): Promise<void> {
  try {
    await adapter.cancelJob(jobId);
  } catch (error) { logger.debug('Cancellation is best effort; the original failure is the useful signal.', error); }
}
