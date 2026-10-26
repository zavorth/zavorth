import * as fs from 'node:fs';
import * as path from 'node:path';

import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { readProviderRuntimeConfig } from '../../../domain/providers/domain/ports/ProviderRuntimeConfigPort.js';
import type {
  CompanionDiscoveryCandidate,
  ICompanionDiscoverySource,
} from '../../../domain/channels/companion/contracts/CompanionProfileContracts.js';

export interface GitRepoDiscoveryAdapterOptions {
  readonly rootDir?: string;
  readonly maxDepth?: number;
}

const DEFAULT_MAX_DEPTH = 2;
const ALWAYS_SKIPPED_DIRS = new Set(['node_modules', '.git']);

/**
 * Repository discovery (U0.5).
 *
 * Privacy contract: this scanner runs only on the local machine, only when
 * the operator explicitly invokes companion setup. It reads nothing outside
 * the configured rootDir, records only directory names and paths, and sends
 * nothing anywhere.
 */
export class GitRepoDiscoveryAdapter implements ICompanionDiscoverySource {
  public readonly sourceKind = 'repository' as const;

  private readonly rootDir: string;
  private readonly maxDepth: number;

  public constructor(options: GitRepoDiscoveryAdapterOptions = {}) {
    this.rootDir = path.resolve(options.rootDir ?? readProviderRuntimeConfig().projectRoot);
    this.maxDepth = Math.max(1, options.maxDepth ?? DEFAULT_MAX_DEPTH);
  }

  public async discover(): Promise<CompanionDiscoveryCandidate[]> {
    try {
      return this.scan();
    } catch (error: unknown) {
      logger.error(
        `[GitRepoDiscovery] Failed to scan for repositories under ${this.rootDir}; repository discovery returned no candidates.`,
        { error: error instanceof Error ? error.message : String(error) },
      );
      return [];
    }
  }

  private scan(): CompanionDiscoveryCandidate[] {
    const candidates: CompanionDiscoveryCandidate[] = [];
    let level: readonly string[] = [this.rootDir];
    for (let depth = 0; depth <= this.maxDepth && level.length > 0; depth += 1) {
      const nextLevel: string[] = [];
      for (const directory of level) {
        if (fs.existsSync(path.join(directory, '.git'))) {
          candidates.push({ kind: 'repository', id: directory, label: path.basename(directory) });
        }
        if (depth < this.maxDepth) {
          nextLevel.push(...this.listChildDirs(directory, depth + 1));
        }
      }
      level = nextLevel;
    }
    return candidates;
  }

  private listChildDirs(directory: string, childDepth: number): string[] {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch (error: unknown) {
      logger.warn(
        `[GitRepoDiscovery] Skipping an unreadable directory during the local repository scan: ${directory}`,
        { error: error instanceof Error ? error.message : String(error) },
      );
      return [];
    }
    const children: string[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      if (ALWAYS_SKIPPED_DIRS.has(entry.name)) {
        continue;
      }
      if (childDepth > 1 && entry.name.startsWith('.')) {
        continue;
      }
      children.push(path.join(directory, entry.name));
    }
    return children;
  }
}
