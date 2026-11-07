/**
 * Self-Update CLI Command Handler
 *
 * Implements canonical `zavorth self-update` execution.
 */

import { ExecuteSelfUpdateUseCase } from '../../../domain/updater/application/ExecuteSelfUpdateUseCase.js';
import { GitHubReleaseAdapter } from '../../../domain/updater/infrastructure/GitHubReleaseAdapter.js';
import { BinarySwapAdapterFactory } from '../../../domain/updater/infrastructure/BinarySwapAdapterFactory.js';
import type { SelfUpdateExecutionOptions } from '../../../domain/updater/domain/models/ReleaseInfo.js';
import * as os from 'node:os';

export function parseSelfUpdateCommandArgs(rawArgs: readonly string[]): {
  readonly isHelp: boolean;
  readonly options: SelfUpdateExecutionOptions;
} {
  const isHelp = rawArgs.includes('--help') || rawArgs.includes('-h');
  const checkOnly = rawArgs.includes('--check');
  const force = rawArgs.includes('--force');
  const dryRun = rawArgs.includes('--dry-run');

  let targetTag: string | undefined;
  const tagIdx = rawArgs.indexOf('--tag');
  if (tagIdx !== -1 && tagIdx + 1 < rawArgs.length) {
    targetTag = rawArgs[tagIdx + 1];
  }

  let channel: 'stable' | 'canary' | undefined;
  const chanIdx = rawArgs.indexOf('--channel');
  if (chanIdx !== -1 && chanIdx + 1 < rawArgs.length) {
    const val = rawArgs[chanIdx + 1].toLowerCase();
    if (val === 'canary' || val === 'stable') {
      channel = val;
    }
  }

  return {
    isHelp,
    options: {
      checkOnly,
      force,
      dryRun,
      targetTag,
      channel,
    },
  };
}

export function printSelfUpdateHelp(): number {
  process.stdout.write(`
Usage: zavorth self-update [options]

Description:
  Updates the Zavorth standalone binary to the latest or specified release
  using resilient zero-downtime atomic swap and integrity verification.

Options:
  --check              Check for available updates without downloading or applying
  --force              Force update even if the installed version is already up to date
  --dry-run            Simulate release discovery and download without replacing the active binary
  --tag <tag>          Update to a specific release tag (e.g. v2.1.0)
  --channel <channel>  Release channel to track: stable (default) or canary
  -h, --help           Display this help message
\n`);
  return 0;
}

export async function runZavorthSelfUpdateCommand(
  rawArgs: readonly string[] = [],
  customUseCase?: ExecuteSelfUpdateUseCase,
): Promise<number> {
  const { isHelp, options } = parseSelfUpdateCommandArgs(rawArgs);

  if (isHelp) {
    return printSelfUpdateHelp();
  }

  const useCase = customUseCase || new ExecuteSelfUpdateUseCase({
    releaseFeed: new GitHubReleaseAdapter(),
    binarySwap: BinarySwapAdapterFactory.create(os.platform()),
    currentVersion: '2.0.0',
    getCurrentBinaryPath: () => process.execPath,
    getPlatform: () => os.platform() as 'win32' | 'darwin' | 'linux',
    getArch: () => os.arch() as 'x64' | 'arm64',
    getTempDir: () => os.tmpdir(),
  });

  if (options.checkOnly) {
    process.stdout.write('Checking for Zavorth updates...\n');
    try {
      const check = await useCase.checkForUpdates(options);
      if (check.updateAvailable) {
        process.stdout.write(`Update available: ${check.latestVersion} (current: ${check.currentVersion})\n`);
        process.stdout.write('Run `zavorth self-update` to apply the update.\n');
      } else {
        process.stdout.write(`Zavorth is up to date (${check.currentVersion}).\n`);
      }
      return 0;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      process.stderr.write(`[Error] Failed to check for updates: ${message}\n`);
      return 1;
    }
  }

  process.stdout.write('Checking release feed and preparing update...\n');
  const result = await useCase.execute(options);

  if (result.success) {
    process.stdout.write(`[OK] ${result.message}\n`);
    if (result.applied) {
      process.stdout.write(`Updated from ${result.previousVersion} to ${result.newVersion} in ${result.durationMs}ms\n`);
    }
    return 0;
  }

  process.stderr.write(`[Error] ${result.message}\n`);
  if (result.rolledBack) {
    process.stderr.write('[Rollback] Restored previous executable safely.\n');
  }
  return 1;
}
