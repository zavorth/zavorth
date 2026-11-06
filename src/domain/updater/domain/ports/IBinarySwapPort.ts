/**
 * Binary Swap Port (Hexagonal Architecture)
 *
 * Defines the contract for atomic in-flight executable replacement,
 * integrity verification, post-flight smoke testing, and zero-downtime rollback.
 */

export interface BinarySwapRequest {
  readonly currentBinaryPath: string;
  readonly stagedNewBinaryPath: string;
  readonly expectedSha256?: string;
}

export interface BinarySwapResult {
  readonly success: boolean;
  readonly previousBinaryBackupPath?: string;
  readonly rolledBack: boolean;
  readonly error?: string;
}

export interface IBinarySwapPort {
  /**
   * Replaces currentBinaryPath with stagedNewBinaryPath atomically.
   * On Windows, applies the Rename-Before-Replace pattern to bypass PE loader lock.
   */
  swapBinary(request: BinarySwapRequest): Promise<BinarySwapResult>;

  /**
   * Executes post-flight smoke test against the newly placed binary.
   */
  verifyBinaryHealth(binaryPath: string): Promise<boolean>;

  /**
   * Rolls back the backup binary into the active position if post-flight checks fail.
   */
  rollback(currentBinaryPath: string, backupPath: string): Promise<boolean>;
}
