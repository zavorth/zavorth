/**
 * Atomic Binary Swap Adapter
 *
 * Implements IBinarySwapPort with Windows Win32 PE Rename-Before-Replace semantics,
 * POSIX atomic rename, health verification, and zero-downtime rollback.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import type {
  BinarySwapRequest,
  BinarySwapResult,
  IBinarySwapPort,
} from '../domain/ports/IBinarySwapPort.js';
import { logger } from '../../../logger.js';

export interface BinarySwapAdapterDependencies {
  readonly platform?: NodeJS.Platform;
  readonly fsModule?: typeof fs;
  readonly spawnSyncFn?: (
    command: string,
    args: readonly string[],
    options: Record<string, unknown>,
  ) => SpawnSyncReturns<string | Buffer>;
}

export class Win32AtomicBinarySwapAdapter implements IBinarySwapPort {
  private readonly platform: NodeJS.Platform;
  private readonly fileSystem: typeof fs;
  private readonly spawnSyncFn: (
    command: string,
    args: readonly string[],
    options: Record<string, unknown>,
  ) => SpawnSyncReturns<string | Buffer>;

  public constructor(dependencies: BinarySwapAdapterDependencies = {}) {
    this.platform = dependencies.platform || process.platform;
    this.fileSystem = dependencies.fsModule || fs;
    this.spawnSyncFn = dependencies.spawnSyncFn || (spawnSync as unknown as Win32AtomicBinarySwapAdapter['spawnSyncFn']);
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

    const currentExists = this.fileSystem.existsSync(currentBinaryPath);
    const backupPath = currentExists
      ? `${currentBinaryPath}.bak_${Date.now()}`
      : undefined;

    try {
      // Step 1: If current binary exists, rename it (Rename-Before-Replace)
      // On Windows, the Win32 PE loader allows renaming executing binaries,
      // which vacates the canonical filename for atomic placement.
      if (currentExists && backupPath) {
        this.fileSystem.renameSync(currentBinaryPath, backupPath);
      }

      // Step 2: Place new binary into canonical path
      this.fileSystem.copyFileSync(stagedNewBinaryPath, currentBinaryPath);

      // Step 3: Ensure execution permission on Unix
      if (this.platform !== 'win32') {
        try {
          this.fileSystem.chmodSync(currentBinaryPath, 0o755);
        } catch (error) { logger.debug('Ignore chmod failures on non-POSIX environments', error); }
      }

      return {
        success: true,
        previousBinaryBackupPath: backupPath,
        rolledBack: false,
      };
    } catch (swapError) {
      const message = swapError instanceof Error ? swapError.message : String(swapError);

      // Attempt immediate recovery if current binary was renamed but new binary could not be placed
      let rolledBack = false;
      if (backupPath && this.fileSystem.existsSync(backupPath) && !this.fileSystem.existsSync(currentBinaryPath)) {
        try {
          this.fileSystem.renameSync(backupPath, currentBinaryPath);
          rolledBack = true;
        } catch {
          rolledBack = false;
        }
      }

      return {
        success: false,
        previousBinaryBackupPath: backupPath,
        rolledBack,
        error: `Atomic binary swap failed: ${message}`,
      };
    }
  }

  public async verifyBinaryHealth(binaryPath: string): Promise<boolean> {
    if (!this.fileSystem.existsSync(binaryPath)) {
      return false;
    }

    try {
      const isWindows = this.platform === 'win32';
      const result = this.spawnSyncFn(binaryPath, ['--version'], {
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 10000,
        shell: isWindows && binaryPath.endsWith('.cmd'),
        windowsHide: true,
      });

      return result.status === 0;
    } catch {
      return false;
    }
  }

  public async rollback(currentBinaryPath: string, backupPath: string): Promise<boolean> {
    if (!this.fileSystem.existsSync(backupPath)) {
      return false;
    }

    try {
      // If broken target binary exists, move it away
      if (this.fileSystem.existsSync(currentBinaryPath)) {
        const failedPath = `${currentBinaryPath}.failed_${Date.now()}`;
        try {
          this.fileSystem.renameSync(currentBinaryPath, failedPath);
        } catch {
          // If rename fails, try unlink
          try {
            this.fileSystem.unlinkSync(currentBinaryPath);
          } catch {
            // Cannot clear destination
            return false;
          }
        }
      }

      // Restore backup binary into active location
      this.fileSystem.renameSync(backupPath, currentBinaryPath);
      return true;
    } catch {
      return false;
    }
  }
}
