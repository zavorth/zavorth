import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export type ReversibilityCoverage = {
  covered: boolean;
  providerId: string;
  reason: string;
};

/**
 * A provider that can vouch, at approval time, that a proposed write to a
 * workspace path can be reverted. Auto-approval of in-zone writes requires
 * an active, clean provider; without coverage the write degrades to a
 * one-shot approval card (honest degradation, never a stub).
 */
export interface ReversibilityProvider {
  readonly id: string;
  coversWriteTo(workspaceRoot: string, absolutePath: string): ReversibilityCoverage;
}

export class ReversibilityProviderRegistry {
  private readonly providers: ReversibilityProvider[] = [];

  public constructor(providers: ReversibilityProvider[] = []) {
    for (const provider of providers) {
      this.register(provider);
    }
  }

  public register(provider: ReversibilityProvider): void {
    this.providers.push(provider);
  }

  public listProviders(): readonly ReversibilityProvider[] {
    return [...this.providers];
  }

  /**
   * First active provider that covers the path wins; when no provider
   * covers it the write must degrade to an approval card.
   */
  public coversWriteTo(workspaceRoot: string, absolutePath: string): ReversibilityCoverage | null {
    for (const provider of this.providers) {
      const coverage = provider.coversWriteTo(workspaceRoot, absolutePath);
      if (coverage.covered) {
        return coverage;
      }
    }
    return null;
  }
}

function git(root: string, args: string[]): { ok: boolean; stdout: string } {
  try {
    const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', timeout: 5000, windowsHide: true });
    if (!result || result.error || result.status !== 0) {
      return { ok: false, stdout: '' };
    }
    return { ok: true, stdout: String(result.stdout || '') };
  } catch {
    return { ok: false, stdout: '' };
  }
}

/**
 * Git-backed reversibility: active only inside a git work tree, clean only
 * for writes git can actually revert — a tracked, unmodified file (git
 * checkout restores it) or a brand-new file that does not exist yet
 * (deleting it restores the prior state). Modified or untracked existing
 * files are NOT covered: their current content would be lost.
 */
export class GitReversibilityProvider implements ReversibilityProvider {
  public readonly id = 'git';

  public coversWriteTo(workspaceRoot: string, absolutePath: string): ReversibilityCoverage {
    const root = path.resolve(workspaceRoot);
    if (!fs.existsSync(path.join(root, '.git'))) {
      return { covered: false, providerId: this.id, reason: 'workspace is not a git work tree' };
    }
    const relative = path.relative(root, path.resolve(absolutePath));
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      return { covered: false, providerId: this.id, reason: 'path is outside the git work tree' };
    }
    const tracked = git(root, ['ls-files', '--error-unmatch', '--', relative]);
    if (!tracked.ok) {
      if (fs.existsSync(absolutePath)) {
        return {
          covered: false,
          providerId: this.id,
          reason: 'existing file is untracked; git cannot restore its current content',
        };
      }
      return {
        covered: true,
        providerId: this.id,
        reason: 'new file; deleting it restores the prior state',
      };
    }
    const status = git(root, ['status', '--porcelain', '--', relative]);
    if (status.ok && status.stdout.trim().length === 0) {
      return { covered: true, providerId: this.id, reason: 'tracked and unmodified; git checkout reverts the write' };
    }
    return {
      covered: false,
      providerId: this.id,
      reason: 'tracked file already carries uncommitted changes',
    };
  }
}

/**
 * Shadow-stash reversibility: snapshots the current content of the target
 * file (or its absence) under the workspace .zavorth shadow stash before the
 * approved write lands, so any later write can be rolled back from the
 * stash. Opt-in: the registry only activates it when explicitly registered,
 * so the reversibility lock degrades honestly when nothing was configured.
 */
export class ShadowStashReversibilityProvider implements ReversibilityProvider {
  public readonly id = 'shadow-stash';

  public coversWriteTo(workspaceRoot: string, absolutePath: string): ReversibilityCoverage {
    const root = path.resolve(workspaceRoot);
    const resolved = path.resolve(absolutePath);
    const relative = path.relative(root, resolved);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      return { covered: false, providerId: this.id, reason: 'path is outside the workspace root' };
    }
    const stashDir = path.join(root, '.zavorth', 'reversibility', 'shadow-stash');
    const snapshotPath = path.join(stashDir, `${createHash('sha256').update(resolved).digest('hex')}.json`);
    try {
      fs.mkdirSync(stashDir, { recursive: true });
      let content: string | null = null;
      let exists = false;
      if (fs.existsSync(resolved)) {
        exists = true;
        content = fs.readFileSync(resolved, 'utf8');
        if (content.includes('\x00')) {
          return {
            covered: false,
            providerId: this.id,
            reason: 'current content is binary; shadow stash keeps text snapshots only',
          };
        }
      }
      fs.writeFileSync(
        snapshotPath,
        JSON.stringify({ path: resolved, exists, ...(exists ? { content } : {}) }),
        'utf8',
      );
      return {
        covered: true,
        providerId: this.id,
        reason: exists ? 'shadow stash snapshot of the current content recorded' : 'absence marker recorded',
      };
    } catch {
      return {
        covered: false,
        providerId: this.id,
        reason: 'shadow stash snapshot failed to persist',
      };
    }
  }
}
