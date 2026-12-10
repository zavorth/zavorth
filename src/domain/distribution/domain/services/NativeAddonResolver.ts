/**
 * Cross-Platform Native Addon Resolver
 *
 * Resolves platform- and architecture-specific native sidecar binaries
 * (such as better_sqlite3.node) across Windows (x64), macOS (Apple Silicon arm64 & Intel x64),
 * and Linux (x64 & arm64).
 */

import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../../../logger.js';

export interface NativeAddonResolutionResult {
  readonly found: boolean;
  readonly resolvedPath?: string;
  readonly platform: NodeJS.Platform;
  readonly arch: string;
  readonly candidatePaths: readonly string[];
  readonly error?: string;
}

export class NativeAddonResolver {
  public static readonly SUPPORTED_TARGETS = [
    'win32-x64',
    'darwin-arm64',
    'darwin-x64',
    'linux-x64',
    'linux-arm64',
  ] as const;

  /**
   * Resolves the location of the native addon binary for the specified platform and architecture.
   */
  public resolveAddon(
    projectRoot: string,
    platform: NodeJS.Platform = process.platform,
    arch: string = process.arch,
    customSearchDirs: readonly string[] = [],
  ): NativeAddonResolutionResult {
    const targetKey = `${platform}-${arch}`;
    const candidates: string[] = [];

    // Custom search directories first
    for (const dir of customSearchDirs) {
      candidates.push(path.join(dir, 'better_sqlite3.node'));
      candidates.push(path.join(dir, targetKey, 'better_sqlite3.node'));
    }

    // Standard prebuilds candidates
    candidates.push(
      path.join(projectRoot, 'node_modules', 'better-sqlite3', 'prebuilds', targetKey, 'better_sqlite3.node'),
    );

    // Compiled build Release candidates
    candidates.push(
      path.join(projectRoot, 'node_modules', 'better-sqlite3', 'build', 'Release', 'better_sqlite3.node'),
    );

    // Dynamic scanning inside prebuilds directory if present
    const prebuildsDir = path.join(projectRoot, 'node_modules', 'better-sqlite3', 'prebuilds');
    if (fs.existsSync(prebuildsDir)) {
      try {
        const entries = fs.readdirSync(prebuildsDir);
        for (const entry of entries) {
          if (entry === targetKey || entry.startsWith(`${platform}-`)) {
            candidates.push(path.join(prebuildsDir, entry, 'better_sqlite3.node'));
          }
        }
      } catch (error) { logger.debug('Non-fatal if directory cannot be read', error); }
    }

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return {
          found: true,
          resolvedPath: candidate,
          platform,
          arch,
          candidatePaths: candidates,
        };
      }
    }

    const isRecognizedTarget = NativeAddonResolver.SUPPORTED_TARGETS.includes(
      targetKey as (typeof NativeAddonResolver.SUPPORTED_TARGETS)[number],
    );

    const errorMessage = isRecognizedTarget
      ? `Native addon better_sqlite3.node not found for target ${targetKey}. Searched ${candidates.length} locations.`
      : `Unsupported platform/architecture target: ${targetKey}. Supported targets: ${NativeAddonResolver.SUPPORTED_TARGETS.join(', ')}`;

    return {
      found: false,
      platform,
      arch,
      candidatePaths: candidates,
      error: errorMessage,
    };
  }
}
