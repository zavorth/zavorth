import type {
  ConversationOutboxRecord,
  ConversationPersistencePort,
  ConversationSubmissionKey,
  OrgId,
} from '@zavorth/gateway-client-core';

export type HostSubmissionReconciliationStatus =
  | { readonly status: 'found_completed'; readonly resultJson: string }
  | { readonly status: 'definitely_absent' }
  | { readonly status: 'indeterminate'; readonly reason: string };

export interface OutboxReconciliationPort {
  reconcileSubmission(
    key: ConversationSubmissionKey,
    record?: ConversationOutboxRecord,
  ): Promise<HostSubmissionReconciliationStatus>;
  redispatchSubmission(record: ConversationOutboxRecord): Promise<string>;
}

export interface OutboxRecoveryOptions {
  readonly persistence: Pick<
    ConversationPersistencePort,
    | 'claimOutboxSubmission'
    | 'completeSubmission'
    | 'listRecoverableSubmissions'
    | 'markSubmissionNeedsReconciliation'
  >;
  readonly reconciliation: OutboxReconciliationPort;
  readonly workerId: string;
  readonly leaseDurationMs?: number;
  readonly maxAttempts?: number;
  readonly baseBackoffMs?: number;
  readonly maxBackoffMs?: number;
  readonly jitterRatio?: number;
  readonly now?: () => number;
  readonly random?: () => number;
}

export interface OutboxRecoveryOutcome {
  readonly key: ConversationSubmissionKey;
  readonly outcome: 'completed_by_reconciliation' | 'redispatched' | 'needs_reconciliation' | 'skipped_lease';
}

export function computeRetryBackoffMs(options: {
  readonly attemptCount: number;
  readonly baseBackoffMs: number;
  readonly maxBackoffMs: number;
  readonly jitterRatio: number;
  readonly randomValue: number;
}): number {
  const exponent = Math.max(0, options.attemptCount - 1);
  const raw = Math.min(options.maxBackoffMs, options.baseBackoffMs * 2 ** exponent);
  const clampedRandom = Math.min(1, Math.max(0, options.randomValue));
  const jitterOffset = (clampedRandom * 2 - 1) * options.jitterRatio * raw;
  return Math.max(1_000, Math.round(raw + jitterOffset));
}

/**
 * Recovers unresolved durable outbox submissions using lease protection and
 * host-side clientId reconciliation rather than blind timeout resends.
 */
export class OutboxRecoveryService {
  readonly #persistence: OutboxRecoveryOptions['persistence'];
  readonly #reconciliation: OutboxReconciliationPort;
  readonly #workerId: string;
  readonly #leaseDurationMs: number;
  readonly #maxAttempts: number;
  readonly #baseBackoffMs: number;
  readonly #maxBackoffMs: number;
  readonly #jitterRatio: number;
  readonly #now: () => number;
  readonly #random: () => number;

  constructor(options: OutboxRecoveryOptions) {
    this.#persistence = options.persistence;
    this.#reconciliation = options.reconciliation;
    this.#workerId = options.workerId;
    this.#leaseDurationMs = options.leaseDurationMs ?? 30_000;
    this.#maxAttempts = options.maxAttempts ?? 5;
    this.#baseBackoffMs = options.baseBackoffMs ?? 2_000;
    this.#maxBackoffMs = options.maxBackoffMs ?? 60_000;
    this.#jitterRatio = options.jitterRatio ?? 0.2;
    this.#now = options.now ?? (() => Date.now());
    this.#random = options.random ?? (() => Math.random());
  }

  async recoverPending(orgId: OrgId, limit = 50): Promise<readonly OutboxRecoveryOutcome[]> {
    const now = this.#now();
    const candidates = await this.#persistence.listRecoverableSubmissions(orgId, now, limit);
    const outcomes: OutboxRecoveryOutcome[] = [];
    for (const candidate of candidates) {
      outcomes.push(await this.recoverOne(candidate.key));
    }
    return outcomes;
  }

  /**
   * Reads persisted outbox entries (including deferred `needs_reconciliation`
   * rows with future `nextAttemptAt`) without claiming leases, returning the
   * earliest timestamp at which recovery should run next.
   */
  async nextScheduledAttemptAt(orgId: OrgId, limit = 50): Promise<number | null> {
    const now = this.#now();
    const records = await this.#persistence.listRecoverableSubmissions(
      orgId,
      Number.MAX_SAFE_INTEGER,
      limit,
    );
    let earliest: number | null = null;
    for (const record of records) {
      let dueAt: number | null = null;
      if (record.state === 'pending') {
        dueAt = record.leaseExpiresAt !== null && record.leaseExpiresAt > now
          ? record.leaseExpiresAt
          : now;
      } else if (record.state === 'dispatching') {
        dueAt = record.leaseExpiresAt ?? now;
      } else if (record.state === 'needs_reconciliation') {
        const attemptAt = record.nextAttemptAt ?? now;
        const leaseAt = record.leaseExpiresAt ?? now;
        dueAt = Math.max(attemptAt, leaseAt);
      }
      if (dueAt !== null && (earliest === null || dueAt < earliest)) {
        earliest = dueAt;
      }
    }
    return earliest;
  }

  async recoverOne(key: ConversationSubmissionKey): Promise<OutboxRecoveryOutcome> {
    const claimTime = this.#now();
    const claimed = await this.#persistence.claimOutboxSubmission({
      key,
      workerId: this.#workerId,
      leaseDurationMs: this.#leaseDurationMs,
      now: claimTime,
    });
    if (!claimed) {
      return { key, outcome: 'skipped_lease' };
    }

    try {
      const check = await this.#reconciliation.reconcileSubmission(key, claimed);
      if (check.status === 'found_completed') {
        await this.#persistence.completeSubmission({
          key,
          resultJson: check.resultJson,
          updatedAt: this.#now(),
          workerId: this.#workerId,
        });
        return { key, outcome: 'completed_by_reconciliation' };
      }

      if (check.status === 'indeterminate') {
        return this.#defer(claimed, check.reason);
      }

      if (claimed.attemptCount > this.#maxAttempts) {
        return this.#defer(
          claimed,
          `Redispatch remains paused after ${this.#maxAttempts} recovery attempts; reconciliation is still required.`,
        );
      }
      if (!claimed.payloadJson) {
        return this.#defer(claimed, 'The durable submission payload is unavailable for redispatch.');
      }

      const resultJson = await this.#reconciliation.redispatchSubmission(claimed);
      await this.#persistence.completeSubmission({
        key,
        resultJson,
        updatedAt: this.#now(),
        workerId: this.#workerId,
      });
      return { key, outcome: 'redispatched' };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return this.#defer(claimed, message);
    }
  }

  async #defer(
    claimed: ConversationOutboxRecord,
    reason: string,
  ): Promise<OutboxRecoveryOutcome> {
    const updatedAt = this.#now();
    const backoffMs = computeRetryBackoffMs({
      attemptCount: claimed.attemptCount,
      baseBackoffMs: this.#baseBackoffMs,
      maxBackoffMs: this.#maxBackoffMs,
      jitterRatio: this.#jitterRatio,
      randomValue: this.#random(),
    });
    await this.#persistence.markSubmissionNeedsReconciliation({
      key: claimed.key,
      workerId: this.#workerId,
      error: reason,
      nextAttemptAt: updatedAt + backoffMs,
      updatedAt,
    });
    return { key: claimed.key, outcome: 'needs_reconciliation' };
  }
}

export interface OutboxRecoverySchedulerOptions {
  readonly orgId: OrgId;
  readonly recovery: Pick<OutboxRecoveryService, 'recoverPending' | 'nextScheduledAttemptAt'>;
  readonly now?: () => number;
  readonly minRescheduleDelayMs?: number;
  readonly subscribeTriggers?: (trigger: () => void) => () => void;
  readonly onError?: (error: unknown) => void;
}

/**
 * Lifecycle-owned outbox recovery scheduler with overlap protection, persisted
 * `nextAttemptAt` timers, reconnect/online wakeups, and clean disposal.
 */
export class OutboxRecoveryScheduler {
  readonly #orgId: OrgId;
  readonly #recovery: Pick<OutboxRecoveryService, 'recoverPending' | 'nextScheduledAttemptAt'>;
  readonly #now: () => number;
  readonly #minRescheduleDelayMs: number;
  readonly #subscribeTriggers?: (trigger: () => void) => () => void;
  readonly #onError?: (error: unknown) => void;
  #running = false;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #inFlight: Promise<readonly OutboxRecoveryOutcome[]> | null = null;
  #rerunRequested = false;
  #unsubscribeTriggers: (() => void) | null = null;

  constructor(options: OutboxRecoverySchedulerOptions) {
    this.#orgId = options.orgId;
    this.#recovery = options.recovery;
    this.#now = options.now ?? (() => Date.now());
    this.#minRescheduleDelayMs = Math.max(50, options.minRescheduleDelayMs ?? 1_000);
    this.#subscribeTriggers = options.subscribeTriggers;
    this.#onError = options.onError;
  }

  get isRunning(): boolean {
    return this.#running;
  }

  start(): void {
    if (this.#running) return;
    this.#running = true;
    if (this.#subscribeTriggers) {
      this.#unsubscribeTriggers = this.#subscribeTriggers(() => {
        void this.triggerNow();
      });
    }
    void this.triggerNow();
  }

  stop(): void {
    if (!this.#running && !this.#timer && !this.#unsubscribeTriggers) return;
    this.#running = false;
    this.#rerunRequested = false;
    this.#clearTimer();
    this.#unsubscribeTriggers?.();
    this.#unsubscribeTriggers = null;
  }

  async scheduleFromPersistence(): Promise<void> {
    if (!this.#running || this.#inFlight) return;
    await this.#scheduleNextPass([]);
  }

  async triggerNow(): Promise<readonly OutboxRecoveryOutcome[]> {
    if (!this.#running) return [];
    if (this.#inFlight) {
      this.#rerunRequested = true;
      return this.#inFlight;
    }

    this.#clearTimer();
    const run = this.#executePass();
    this.#inFlight = run;
    try {
      return await run;
    } finally {
      if (this.#inFlight === run) {
        this.#inFlight = null;
      }
      if (this.#running && this.#rerunRequested) {
        this.#rerunRequested = false;
        void this.triggerNow();
      }
    }
  }

  async #executePass(): Promise<readonly OutboxRecoveryOutcome[]> {
    try {
      const outcomes = await this.#recovery.recoverPending(this.#orgId);
      if (this.#running && !this.#rerunRequested) {
        await this.#scheduleNextPass(outcomes);
      }
      return outcomes;
    } catch (error: unknown) {
      this.#onError?.(error);
      if (this.#running && !this.#rerunRequested) {
        this.#armTimer(this.#minRescheduleDelayMs);
      }
      return [];
    }
  }

  async #scheduleNextPass(outcomes: readonly OutboxRecoveryOutcome[]): Promise<void> {
    if (!this.#running) return;
    let earliest: number | null = null;
    try {
      earliest = await this.#recovery.nextScheduledAttemptAt(this.#orgId);
    } catch (error: unknown) {
      this.#onError?.(error);
    }

    if (!this.#running || earliest === null) return;
    const rawDelay = earliest - this.#now();
    const hadImmediateDefer = outcomes.some((o) => o.outcome === 'needs_reconciliation');
    const delayMs = hadImmediateDefer
      ? Math.max(this.#minRescheduleDelayMs, rawDelay)
      : Math.max(0, rawDelay);
    this.#armTimer(delayMs);
  }

  #armTimer(delayMs: number): void {
    this.#clearTimer();
    if (!this.#running) return;
    this.#timer = setTimeout(() => {
      this.#timer = null;
      if (!this.#running) return;
      void this.triggerNow();
    }, delayMs);
  }

  #clearTimer(): void {
    if (this.#timer !== null) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
  }
}
