/**
 * Contract for persistent, crash-resilient Sentinel authorization lease storage.
 */
export interface SentinelLeaseRecord {
  readonly leaseId: string;
  readonly secretKey: string;
  readonly expiresAt: number;
  readonly signature: string;
  readonly createdAt: number;
}

export interface ISentinelLeaseStore {
  /**
   * Appends an issued lease to the persistent journal.
   */
  recordLease(lease: SentinelLeaseRecord): Promise<void>;

  /**
   * Records that a single-use lease was consumed.
   */
  consumeLease(leaseId: string): Promise<void>;

  /**
   * Revokes an active lease explicitly.
   */
  revokeLease(leaseId: string): Promise<void>;

  /**
   * Rehydrates all unexpired, unconsumed active leases from the journal upon startup/restart.
   */
  rehydrate(now?: number): Promise<Map<string, { secretKey: string; expiresAt: number; signature: string }>>;

  /**
   * Flushes and compacts the journal to avoid unbounded file growth.
   */
  compact(): Promise<void>;

  /**
   * Closes store resources.
   */
  close(): Promise<void>;
}
