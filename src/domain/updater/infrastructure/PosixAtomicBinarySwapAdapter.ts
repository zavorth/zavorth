/**
 * POSIX Atomic Binary Swap Adapter
 *
 * Implements IBinarySwapPort for POSIX environments (macOS / Darwin and Linux).
 * Leverages native POSIX rename(2) atomicity, sets execute permissions (0o755),
 * manages rollback backups, and validates post-flight health.
 */

import * as fs from 'node:fs';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import type {
  BinarySwapRequest,
  BinarySwapResult,
  IBinarySwapPort,
} from '../domain/ports/IBinarySwapPort.js';
import { logger } from '../../../logger.js';

export interface PosixBinarySwapDependencies {
  readonly platform?: NodeJS.Platform;
  readonly fsModule?: typeof fs;
  readonly spawnSyncFn?: (
    command: string,
    args: readonly string[],
    options: Record<string, unknown>,
  ) => SpawnSyncReturns<string | Buffer>;
}

export class PosixAtomicBinarySwapAdapter implements IBinarySwapPort {
  private readonly platform: NodeJS.Platform;
  private readonly fileSystem: typeof fs;
  private readonly spawnSyncFn: (
    command: string,
    args: readonly string[],
    options: Record<string, unknown>,
  ) => SpawnSyncReturns<string | Buffer>;

  public constructor(dependencies: PosixBinarySwapDependencies = {}) {
    this.platform = dependencies.platform || process.platform;
    this.fileSystem = dependencies.fsModule || fs;
    this.spawnSyncFn = dependencies.spawnSyncFn || (spawnSync as unknown as PosixAtomicBinarySwapAdapter['spawnSyncFn']);
  }

  public async swapBinary(request: BinarySwapRequest): Promise<BinarySwapResult> {
    const { currentBinaryPath, stagedNewBinaryPath } = request;

    if (!this.fileSystem.existsSync(stagedNewBinaryPath)) {
      return {
        success: false,
        rolledBack: false,
        error: `Staged new binary not found at ${stagedNewBinaryPath}`,
      };
    }

    // Ensure staged new binary has executable permissions on POSIX
    try {
      this.fileSystem.chmodSync(stagedNewBinaryPath, 0o755);
    } catch (error) { logger.debug('Ignore if chmod is not permitted on mounted or virtual filesystems', error); }

    const currentExists = this.fileSystem.existsSync(currentBinaryPath);
    const backupPath = currentExists
      ? `${currentBinaryPath}.posix_bak_${Date.now()}`
      : undefined;

    try {
      // Step 1: Create backup copy if current binary exists for rollback capability
      if (currentExists && backupPath) {
        this.fileSystem.copyFileSync(currentBinaryPath, backupPath);
      }

      // Step 2: Atomic rename into place via POSIX rename(2)
      this.fileSystem.renameSync(stagedNewBinaryPath, currentBinaryPath);

      // Step 3: Post-flight health verification
      const isHealthy = await this.verifyBinaryHealth(currentBinaryPath);

      if (!isHealthy) {
        if (backupPath && this.fileSystem.existsSync(backupPath)) {
          await this.rollback(currentBinaryPath, backupPath);
          return {
            success: false,
            previousBinaryBackupPath: backupPath,
            rolledBack: true,
            error: 'Post-flight health verification failed; restored previous release.',
          };
        }

        return {
          success: false,
          rolledBack: false,
          error: 'Post-flight health verification failed and no backup was available.',
        };
      }

      // Step 4: Clean up temporary backup on success
      if (backupPath && this.fileSystem.existsSync(backupPath)) {
        try {
          this.fileSystem.unlinkSync(backupPath);
        } catch (error) { logger.debug('Non-fatal if backup cleanup is delayed', error); }
      }

      return {
        success: true,
        previousBinaryBackupPath: backupPath,
        rolledBack: false,
      };
    } catch (error) {
      if (backupPath && this.fileSystem.existsSync(backupPath)) {
        await this.rollback(currentBinaryPath, backupPath);
        return {
          success: false,
          previousBinaryBackupPath: backupPath,
          rolledBack: true,
          error: `Swap operation threw an error: ${error instanceof Error ? error.message : String(error)}; previous release restored.`,
        };
      }

      return {
        success: false,
        rolledBack: false,
        error: `Swap operation threw an error: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  public async verifyBinaryHealth(binaryPath: string): Promise<boolean> {
    try {
      const result = this.spawnSyncFn(binaryPath, ['--version'], {
        encoding: 'utf8',
        timeout: 10000,
        stdio: 'pipe',
      });

      return result.status === 0;
    } catch {
      return false;
    }
  }

  public async rollback(currentBinaryPath: string, backupPath: string): Promise<boolean> {
    try {
      if (!this.fileSystem.existsSync(backupPath)) {
        return false;
      }

      this.fileSystem.renameSync(backupPath, currentBinaryPath);
      return true;
    } catch {
      return false;
    }
  }
}
