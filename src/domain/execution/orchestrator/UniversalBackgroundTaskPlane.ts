import { v4 as uuidv4 } from 'uuid';

import { computeRetryDelayMs } from '../../providers/infrastructure/protocols/RetryPolicyEngine.js';

export type BackgroundJobStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'expired';

export interface OriginMetadata {
  channelId: string;
  targetId: string;
  actorId?: string | null;
  locale?: string | null;
  metadata?: Record<string, unknown>;
}

export interface BackgroundJobResult<T = unknown> {
  jobId: string;
  success: boolean;
  data?: T;
  error?: string;
  durationMs: number;
}

export interface ICompletionNotifier {
  notifyCompletion(origin: OriginMetadata, result: BackgroundJobResult): Promise<void>;
}

export interface BackgroundJobRetryPolicy {
  maxRetries: number;
  backoffMs: number;
  backoffMultiplier?: number;
}

export interface BackgroundTaskDefinition<T = unknown> {
  id?: string;
  name: string;
  idempotencyKey?: string;
  execute: (signal: AbortSignal) => Promise<T>;
  retryPolicy?: BackgroundJobRetryPolicy;
  ttlMs?: number;
  origin?: OriginMetadata;
}

export interface BackgroundJobRecord<T = unknown> {
  id: string;
  name: string;
  idempotencyKey?: string;
  status: BackgroundJobStatus;
  retryPolicy?: BackgroundJobRetryPolicy;
  retryCount: number;
  ttlMs?: number;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  expiresAt?: number;
  origin?: OriginMetadata;
  result?: BackgroundJobResult<T>;
  cancellationReason?: string;
}

export interface UniversalBackgroundTaskPlaneOptions {
  notifier?: ICompletionNotifier | null;
  retentionWindowMs?: number;
}

export class UniversalBackgroundTaskPlane {
  private readonly jobs = new Map<string, BackgroundJobRecord<unknown>>();
  private readonly idempotencyIndex = new Map<string, string>();
  private readonly abortControllers = new Map<string, AbortController>();
  private readonly jobResolvers = new Map<string, (result: BackgroundJobResult<unknown>) => void>();
  private readonly jobPromises = new Map<string, Promise<BackgroundJobResult<unknown>>>();
  private readonly activeTimeouts = new Set<NodeJS.Timeout>();
  private notifier: ICompletionNotifier | null;
  private readonly retentionWindowMs: number;

  constructor(options?: UniversalBackgroundTaskPlaneOptions) {
    this.notifier = options?.notifier ?? null;
    this.retentionWindowMs = options?.retentionWindowMs ?? 24 * 60 * 60 * 1000;
  }

  public setNotifier(notifier: ICompletionNotifier | null): void {
    this.notifier = notifier;
  }

  public getNotifier(): ICompletionNotifier | null {
    return this.notifier;
  }

  public async submit<T = unknown>(definition: BackgroundTaskDefinition<T>): Promise<BackgroundJobRecord<T>> {
    return this.submitTask<T>(definition);
  }

  public async submitTask<T = unknown>(definition: BackgroundTaskDefinition<T>): Promise<BackgroundJobRecord<T>> {
    const now = Date.now();

    if (definition.idempotencyKey) {
      const existingJobId = this.idempotencyIndex.get(definition.idempotencyKey);
      if (existingJobId) {
        const existingRecord = this.jobs.get(existingJobId) as BackgroundJobRecord<T> | undefined;
        if (existingRecord) {
          if (existingRecord.expiresAt && now > existingRecord.expiresAt && !this.isTerminal(existingRecord.status)) {
            this.handleJobExpiration(existingRecord);
          }
          return existingRecord;
        }
      }
    }

    const jobId = definition.id?.trim() ? definition.id.trim() : uuidv4();
    const expiresAt = definition.ttlMs !== undefined && definition.ttlMs > 0 ? now + definition.ttlMs : undefined;
    const controller = new AbortController();

    const record: BackgroundJobRecord<T> = {
      id: jobId,
      name: definition.name,
      idempotencyKey: definition.idempotencyKey,
      status: 'pending',
      retryPolicy: definition.retryPolicy,
      retryCount: 0,
      ttlMs: definition.ttlMs,
      createdAt: now,
      expiresAt,
      origin: definition.origin,
    };

    this.jobs.set(jobId, record as BackgroundJobRecord<unknown>);
    if (definition.idempotencyKey) {
      this.idempotencyIndex.set(definition.idempotencyKey, jobId);
    }
    this.abortControllers.set(jobId, controller);

    let resolvePromise!: (result: BackgroundJobResult<unknown>) => void;
    const completionPromise = new Promise<BackgroundJobResult<unknown>>((resolve) => {
      resolvePromise = resolve;
    });
    this.jobResolvers.set(jobId, resolvePromise);
    this.jobPromises.set(jobId, completionPromise);

    void this.executeJobLoop<T>(record, definition, controller);

    return record;
  }

  public getJob(jobId: string): BackgroundJobRecord<unknown> | undefined {
    return this.jobs.get(jobId);
  }

  public getJobByIdempotencyKey(key: string): BackgroundJobRecord<unknown> | undefined {
    const jobId = this.idempotencyIndex.get(key);
    if (!jobId) {
      return undefined;
    }
    return this.jobs.get(jobId);
  }

  public getAllJobs(): BackgroundJobRecord<unknown>[] {
    return Array.from(this.jobs.values());
  }

  public async cancelJob(jobId: string, reason?: string): Promise<boolean> {
    const record = this.jobs.get(jobId);
    if (!record || this.isTerminal(record.status)) {
      return false;
    }

    record.cancellationReason = reason || 'Cancelled by caller';
    const controller = this.abortControllers.get(jobId);
    if (controller) {
      controller.abort(new Error(record.cancellationReason));
    }

    this.finalizeJob(record, 'cancelled', undefined, record.cancellationReason);
    return true;
  }

  public async waitForJob<T = unknown>(jobId: string, timeoutMs?: number): Promise<BackgroundJobResult<T>> {
    const existing = this.jobs.get(jobId);
    if (existing && this.isTerminal(existing.status) && existing.result) {
      return existing.result as BackgroundJobResult<T>;
    }

    const promise = this.jobPromises.get(jobId);
    if (!promise) {
      throw new Error(`Job '${jobId}' not found in execution tracking`);
    }

    if (timeoutMs === undefined || timeoutMs <= 0) {
      const res = await promise;
      return res as BackgroundJobResult<T>;
    }

    let timeoutHandle: NodeJS.Timeout | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new Error(`Timed out waiting for job '${jobId}' after ${timeoutMs}ms`));
      }, timeoutMs);
      this.activeTimeouts.add(timeoutHandle);
    });

    try {
      const result = await Promise.race([promise, timeoutPromise]);
      return result as BackgroundJobResult<T>;
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        this.activeTimeouts.delete(timeoutHandle);
      }
    }
  }

  public pruneExpiredJobs(currentTime: number = Date.now()): number {
    let pruned = 0;

    for (const [jobId, record] of Array.from(this.jobs.entries())) {
      if (!this.isTerminal(record.status) && record.expiresAt !== undefined && currentTime >= record.expiresAt) {
        this.handleJobExpiration(record);
      }

      if (this.isTerminal(record.status)) {
        const referenceTime = record.completedAt ?? record.createdAt;
        if (currentTime - referenceTime >= this.retentionWindowMs) {
          this.jobs.delete(jobId);
          if (record.idempotencyKey) {
            this.idempotencyIndex.delete(record.idempotencyKey);
          }
          this.jobPromises.delete(jobId);
          this.jobResolvers.delete(jobId);
          this.abortControllers.delete(jobId);
          pruned++;
        }
      }
    }

    return pruned;
  }

  public dispose(): void {
    for (const timeout of Array.from(this.activeTimeouts)) {
      clearTimeout(timeout);
    }
    this.activeTimeouts.clear();

    for (const [jobId, controller] of Array.from(this.abortControllers.entries())) {
      controller.abort(new Error('Plane disposed'));
      const record = this.jobs.get(jobId);
      if (record && !this.isTerminal(record.status)) {
        this.finalizeJob(record, 'cancelled', undefined, 'UniversalBackgroundTaskPlane disposed');
      }
    }

    this.abortControllers.clear();
  }

  private async executeJobLoop<T>(
    record: BackgroundJobRecord<T>,
    definition: BackgroundTaskDefinition<T>,
    controller: AbortController,
  ): Promise<void> {
    record.status = 'running';
    record.startedAt = Date.now();

    const maxRetries = definition.retryPolicy?.maxRetries ?? 0;
    const baseBackoffMs = definition.retryPolicy?.backoffMs ?? 100;
    const backoffMultiplier = definition.retryPolicy?.backoffMultiplier ?? 2;

    for (;;) {
      if (this.isTerminal(record.status)) {
        return;
      }

      const now = Date.now();
      if (record.expiresAt !== undefined && now >= record.expiresAt) {
        this.finalizeJob(record, 'expired', undefined, 'Task TTL expired before execution');
        return;
      }

      if (controller.signal.aborted) {
        this.finalizeJob(
          record,
          'cancelled',
          undefined,
          record.cancellationReason || 'Task was cancelled',
        );
        return;
      }

      let ttlTimer: NodeJS.Timeout | undefined;
      if (record.expiresAt !== undefined) {
        const remaining = Math.max(0, record.expiresAt - now);
        ttlTimer = setTimeout(() => {
          if (!this.isTerminal(record.status)) {
            controller.abort(new Error('Task TTL expired during execution'));
            this.finalizeJob(record, 'expired', undefined, 'Task TTL expired');
          }
        }, remaining);
        this.activeTimeouts.add(ttlTimer);
      }

      try {
        const outcome = await definition.execute(controller.signal);

        if (ttlTimer) {
          clearTimeout(ttlTimer);
          this.activeTimeouts.delete(ttlTimer);
        }

        if (this.isTerminal(record.status)) {
          return;
        }

        if (controller.signal.aborted) {
          if (record.expiresAt !== undefined && Date.now() >= record.expiresAt) {
            this.finalizeJob(record, 'expired', undefined, 'Task TTL expired');
          } else {
            this.finalizeJob(
              record,
              'cancelled',
              undefined,
              record.cancellationReason || 'Task was cancelled',
            );
          }
          return;
        }

        this.finalizeJob(record, 'completed', outcome, undefined);
        return;
      } catch (err: unknown) {
        if (ttlTimer) {
          clearTimeout(ttlTimer);
          this.activeTimeouts.delete(ttlTimer);
        }

        if (this.isTerminal(record.status)) {
          return;
        }

        if (controller.signal.aborted) {
          if (record.expiresAt !== undefined && Date.now() >= record.expiresAt) {
            this.finalizeJob(record, 'expired', undefined, 'Task TTL expired');
          } else {
            this.finalizeJob(
              record,
              'cancelled',
              undefined,
              record.cancellationReason || 'Task was cancelled',
            );
          }
          return;
        }

        const errorMessage = err instanceof Error ? err.message : String(err);

        if (record.retryCount < maxRetries) {
          record.retryCount++;
          const currentBackoff = computeRetryDelayMs({
            baseDelayMs: baseBackoffMs,
            attempt: record.retryCount - 1,
            multiplier: backoffMultiplier,
          });

          if (record.expiresAt !== undefined && Date.now() + currentBackoff >= record.expiresAt) {
            this.finalizeJob(
              record,
              'expired',
              undefined,
              `Task TTL expired during retry delay (${errorMessage})`,
            );
            return;
          }

          const waitCompleted = await this.waitAbortable(currentBackoff, controller.signal);
          if (!waitCompleted) {
            if (record.expiresAt !== undefined && Date.now() >= record.expiresAt) {
              this.finalizeJob(record, 'expired', undefined, 'Task TTL expired');
            } else {
              this.finalizeJob(
                record,
                'cancelled',
                undefined,
                record.cancellationReason || 'Task was cancelled',
              );
            }
            return;
          }

          continue;
        }

        this.finalizeJob(record, 'failed', undefined, errorMessage);
        return;
      }
    }
  }

  private finalizeJob<T>(
    record: BackgroundJobRecord<T>,
    status: BackgroundJobStatus,
    data?: T,
    error?: string,
  ): BackgroundJobResult<T> {
    if (this.isTerminal(record.status) && record.result) {
      return record.result as BackgroundJobResult<T>;
    }

    const now = Date.now();
    record.status = status;
    record.completedAt = now;

    const durationMs = record.startedAt ? Math.max(0, now - record.startedAt) : Math.max(0, now - record.createdAt);

    const result: BackgroundJobResult<T> = {
      jobId: record.id,
      success: status === 'completed',
      durationMs,
      ...(data !== undefined ? { data } : {}),
      ...(error !== undefined ? { error } : {}),
    };

    record.result = result;
    this.abortControllers.delete(record.id);

    const resolver = this.jobResolvers.get(record.id);
    if (resolver) {
      resolver(result as BackgroundJobResult<unknown>);
    }

    if (record.origin && this.notifier) {
      this.dispatchNotification(record.origin, result as BackgroundJobResult<unknown>);
    }

    return result;
  }

  private handleJobExpiration(record: BackgroundJobRecord<unknown>): void {
    const controller = this.abortControllers.get(record.id);
    if (controller) {
      controller.abort(new Error('Task TTL expired'));
    }
    this.finalizeJob(record, 'expired', undefined, 'Task TTL expired');
  }

  private dispatchNotification(origin: OriginMetadata, result: BackgroundJobResult): void {
    if (!this.notifier) {
      return;
    }

    Promise.resolve()
      .then(() => this.notifier?.notifyCompletion(origin, result))
      .catch(() => {
        // Defensive non-blocking degradation
      });
  }

  private waitAbortable(ms: number, signal: AbortSignal): Promise<boolean> {
    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve(false);
        return;
      }

      const onAbort = () => {
        clearTimeout(timeout);
        this.activeTimeouts.delete(timeout);
        signal.removeEventListener('abort', onAbort);
        resolve(false);
      };

      const timeout = setTimeout(() => {
        this.activeTimeouts.delete(timeout);
        signal.removeEventListener('abort', onAbort);
        resolve(true);
      }, ms);

      this.activeTimeouts.add(timeout);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  private isTerminal(status: BackgroundJobStatus): boolean {
    return status === 'completed' || status === 'failed' || status === 'cancelled' || status === 'expired';
  }
}
