/**
 * Application Use Case: Execute Self-Update
 *
 * Coordinates checking, downloading, integrity verification, atomic swap,
 * health checks, and instant rollback for standalone binaries.
 */

import type { IReleaseFeedPort } from '../domain/ports/IReleaseFeedPort.js';
import type { IBinarySwapPort } from '../domain/ports/IBinarySwapPort.js';
import type {
  ReleaseAsset,
  ReleaseInfo,
  SelfUpdateCheckResult,
  SelfUpdateExecutionOptions,
  SelfUpdateExecutionResult,
} from '../domain/models/ReleaseInfo.js';
import { SemverComparator } from '../domain/services/SemverComparator.js';

export interface SelfUpdateUseCaseDependencies {
  readonly releaseFeed: IReleaseFeedPort;
  readonly binarySwap: IBinarySwapPort;
  readonly currentVersion: string;
  readonly getCurrentBinaryPath: () => string;
  readonly getPlatform: () => 'win32' | 'darwin' | 'linux';
  readonly getArch: () => 'x64' | 'arm64';
  readonly getTempDir: () => string;
}

export class ExecuteSelfUpdateUseCase {
  private readonly releaseFeed: IReleaseFeedPort;
  private readonly binarySwap: IBinarySwapPort;
  private readonly currentVersion: string;
  private readonly getCurrentBinaryPath: () => string;
  private readonly getPlatform: () => 'win32' | 'darwin' | 'linux';
  private readonly getArch: () => 'x64' | 'arm64';
  private readonly getTempDir: () => string;

  public constructor(deps: SelfUpdateUseCaseDependencies) {
    this.releaseFeed = deps.releaseFeed;
    this.binarySwap = deps.binarySwap;
    this.currentVersion = deps.currentVersion;
    this.getCurrentBinaryPath = deps.getCurrentBinaryPath;
    this.getPlatform = deps.getPlatform;
    this.getArch = deps.getArch;
    this.getTempDir = deps.getTempDir;
  }

  public async checkForUpdates(
    options: Pick<SelfUpdateExecutionOptions, 'channel' | 'targetTag'> = {},
  ): Promise<SelfUpdateCheckResult> {
    const latestRelease = await this.releaseFeed.getLatestRelease({
      channel: options.channel || 'stable',
      targetTag: options.targetTag,
    });

    if (!latestRelease) {
      return {
        currentVersion: this.currentVersion,
        latestVersion: this.currentVersion,
        updateAvailable: false,
      };
    }

    const platform = this.getPlatform();
    const arch = this.getArch();
    const targetAsset = this.releaseFeed.resolvePlatformAsset(latestRelease, platform, arch) || undefined;
    const isNewer = SemverComparator.isNewer(latestRelease.version, this.currentVersion);

    return {
      currentVersion: this.currentVersion,
      latestVersion: latestRelease.version,
      updateAvailable: isNewer,
      release: latestRelease,
      targetAsset,
    };
  }

  public async execute(options: SelfUpdateExecutionOptions = {}): Promise<SelfUpdateExecutionResult> {
    const startTime = Date.now();
    let check: SelfUpdateCheckResult | undefined;

    try {
      check = await this.checkForUpdates(options);

      if (options.checkOnly) {
        return {
          success: true,
          applied: false,
          rolledBack: false,
          previousVersion: this.currentVersion,
          newVersion: check ? check.latestVersion : this.currentVersion,
          message: check.updateAvailable
            ? `Newer version available: ${check.latestVersion} (current: ${this.currentVersion})`
            : `Zavorth is up to date (${this.currentVersion}).`,
          durationMs: Date.now() - startTime,
        };
      }

      if (!check.updateAvailable && !options.force) {
        return {
          success: true,
          applied: false,
          rolledBack: false,
          previousVersion: this.currentVersion,
          newVersion: this.currentVersion,
          message: `Already running the latest version (${this.currentVersion}). Use --force to reinstall.`,
          durationMs: Date.now() - startTime,
        };
      }

      if (!check.release || !check.targetAsset) {
        return {
          success: false,
          applied: false,
          rolledBack: false,
          previousVersion: this.currentVersion,
          newVersion: check ? check.latestVersion : this.currentVersion,
          message: `No compatible binary release asset found for platform ${this.getPlatform()}-${this.getArch()}.`,
          durationMs: Date.now() - startTime,
        };
      }

      if (options.dryRun) {
        return {
          success: true,
          applied: false,
          rolledBack: false,
          previousVersion: this.currentVersion,
          newVersion: check ? check.latestVersion : this.currentVersion,
          message: `[Dry Run] Would download ${check.targetAsset.name} and update to ${check.latestVersion}.`,
          durationMs: Date.now() - startTime,
        };
      }

      const tempDir = this.getTempDir();
      const stagedBinaryPath = `${tempDir}/staged_${Date.now()}_${check.targetAsset.name}`;

      // 1. Download asset
      const downloadResult = await this.releaseFeed.downloadAsset(check.targetAsset, stagedBinaryPath);

      // 2. Verify SHA256 integrity if present on asset
      if (check.targetAsset.sha256 && check.targetAsset.sha256.toLowerCase() !== downloadResult.sha256.toLowerCase()) {
        return {
          success: false,
          applied: false,
          rolledBack: false,
          previousVersion: this.currentVersion,
          newVersion: check ? check.latestVersion : this.currentVersion,
          message: `Integrity check failed: Expected SHA256 ${check.targetAsset.sha256}, got ${downloadResult.sha256}.`,
          durationMs: Date.now() - startTime,
        };
      }

      // 3. Perform atomic binary swap
      const currentBinaryPath = options.binaryPath || this.getCurrentBinaryPath();
      const swapResult = await this.binarySwap.swapBinary({
        currentBinaryPath,
        stagedNewBinaryPath: stagedBinaryPath,
        expectedSha256: check.targetAsset.sha256,
      });

      if (!swapResult.success) {
        return {
          success: false,
          applied: false,
          rolledBack: swapResult.rolledBack,
          previousVersion: this.currentVersion,
          newVersion: this.currentVersion,
          message: `Binary replacement failed: ${swapResult.error || 'Unknown swap error'}`,
          durationMs: Date.now() - startTime,
          backupPath: swapResult.previousBinaryBackupPath,
        };
      }

      // 4. Post-flight health verification
      const isHealthy = await this.binarySwap.verifyBinaryHealth(currentBinaryPath);
      if (!isHealthy) {
        // Rollback immediately if health check fails
        if (swapResult.previousBinaryBackupPath) {
          await this.binarySwap.rollback(currentBinaryPath, swapResult.previousBinaryBackupPath);
        }
        return {
          success: false,
          applied: false,
          rolledBack: true,
          previousVersion: this.currentVersion,
          newVersion: this.currentVersion,
          message: 'Post-flight health verification failed. Reverted to previous version automatically.',
          durationMs: Date.now() - startTime,
          backupPath: swapResult.previousBinaryBackupPath,
        };
      }

      return {
        success: true,
        applied: true,
        rolledBack: false,
        previousVersion: this.currentVersion,
        newVersion: check ? check.latestVersion : this.currentVersion,
        message: `Successfully updated Zavorth from ${this.currentVersion} to ${check.latestVersion}.`,
        durationMs: Date.now() - startTime,
        backupPath: swapResult.previousBinaryBackupPath,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        applied: false,
        rolledBack: false,
        previousVersion: this.currentVersion,
        newVersion: check ? check.latestVersion : this.currentVersion,
        message: `Self-update failed unexpectedly: ${message}`,
        durationMs: Date.now() - startTime,
      };
    }
  }
}
