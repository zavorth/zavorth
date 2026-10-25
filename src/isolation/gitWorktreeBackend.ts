import fs from 'node:fs';
import path from 'node:path';
import { GitWorktreeManager } from '../domain/execution/agents/worktree/GitWorktreeManager.js';
import type { IIsolationBackend, IsolatedWorkspace, IsolationRequest } from './isolationTypes.js';

function sanitizeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9-_]/g, '_').slice(0, 120) || 'run';
}

/**
 * Git-worktree backend. Reuses the proven worktree manager: each rehearsal
 * gets its own branch under an isolated directory, the host checkout is never
 * modified. Both the worktree directory and git metadata live under ignored
 * paths, so stale entries never pollute user status.
 */
export class GitWorktreeBackend implements IIsolationBackend {
  public readonly kind = 'git-worktree' as const;
  private readonly defaultManager: GitWorktreeManager;
  private readonly managersByRoot = new Map<string, GitWorktreeManager>();
  private readonly ownersByWorktree = new Map<string, GitWorktreeManager>();

  constructor(manager?: GitWorktreeManager) {
    this.defaultManager = manager || new GitWorktreeManager();
  }

  public getManager(): GitWorktreeManager {
    return this.defaultManager;
  }

  private managerFor(workspaceRoot: string): GitWorktreeManager {
    const key = workspaceRoot.trim() || process.cwd();
    const cached = this.managersByRoot.get(key);
    if (cached) return cached;
    const created = new GitWorktreeManager(key);
    this.managersByRoot.set(key, created);
    return created;
  }

  public async isAvailable(workspaceRoot: string): Promise<boolean> {
    try {
      return await this.managerFor(workspaceRoot).isGitRepository();
    } catch {
      return false;
    }
  }

  public async prepare(request: IsolationRequest): Promise<IsolatedWorkspace> {
    const manager = this.managerFor(request.workspaceRoot);
    const worktreeId = sanitizeId(`${request.runId}-round-${request.round ?? 0}`);
    const info = await manager.createWorktree(worktreeId, request.baseBranch);
    this.ownersByWorktree.set(info.id, manager);
    return {
      kind: 'git-worktree',
      path: info.path,
      worktreeId: info.id,
      branch: info.branch,
      baseBranch: info.baseBranch,
      createdAt: info.createdAt,
    };
  }

  private ownerOf(workspace: IsolatedWorkspace): GitWorktreeManager {
    if (workspace.worktreeId) {
      const owner = this.ownersByWorktree.get(workspace.worktreeId);
      if (owner) return owner;
    }
    return this.defaultManager;
  }

  public async getDiff(workspace: IsolatedWorkspace): Promise<string> {
    if (!workspace.worktreeId) return '';
    try {
      return await this.ownerOf(workspace).getWorktreeDiff(workspace.worktreeId);
    } catch {
      return '';
    }
  }

  public async dispose(workspace: IsolatedWorkspace): Promise<boolean> {
    if (!workspace.worktreeId) return false;
    try {
      const done = await this.ownerOf(workspace).cleanupWorktree(workspace.worktreeId);
      this.ownersByWorktree.delete(workspace.worktreeId);
      return done;
    } catch {
      return false;
    }
  }

  /**
   * Ephemeral per-round commit. Keeps every attempt replayable without ever
   * touching the host branch; callers decide what to merge.
   */
  public async commitRound(workspace: IsolatedWorkspace, message: string): Promise<string | null> {
    if (!workspace.worktreeId) return null;
    try {
      const result = await this.ownerOf(workspace).commitWorktree(workspace.worktreeId, message);
      return result.commitHash;
    } catch {
      return null;
    }
  }
}

export function removeDirIfExists(targetPath: string): boolean {
  try {
    if (!fs.existsSync(targetPath)) return true;
    const resolved = path.resolve(targetPath);
    fs.rmSync(resolved, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    return true;
  } catch {
    return false;
  }
}
