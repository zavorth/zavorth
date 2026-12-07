import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function cleanGitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  delete env.GIT_OBJECT_DIRECTORY;
  delete env.GIT_ALTERNATE_OBJECT_DIRECTORIES;
  delete env.GIT_COMMON_DIR;
  return env;
}

export interface GitWorktreeEntry {
  readonly path: string;
  readonly head: string;
  readonly branch: string;
  readonly isMain: boolean;
}

export interface GitWorktreeActionResult {
  readonly ok: boolean;
  readonly message: string;
  readonly worktrees?: readonly GitWorktreeEntry[];
  readonly createdPath?: string;
}

function sanitizeBranchSegment(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9/_-]+/g, '-')
    .replace(/^[-/]+|[-/]+$/g, '')
    .slice(0, 64);
}

export function parseGitWorktreePorcelain(output: string, mainPath: string): readonly GitWorktreeEntry[] {
  const blocks = output.trim().split(/\r?\n\r?\n/);
  const entries: GitWorktreeEntry[] = [];
  const normalizedMain = path.resolve(mainPath);

  for (const block of blocks) {
    if (!block.trim()) continue;
    let wtPath = '';
    let head = '';
    let branch = 'detached';
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) {
        wtPath = line.slice('worktree '.length).trim();
      } else if (line.startsWith('HEAD ')) {
        head = line.slice('HEAD '.length).trim().slice(0, 8);
      } else if (line.startsWith('branch ')) {
        branch = line.slice('branch '.length).trim().replace(/^refs\/heads\//, '');
      }
    }
    if (wtPath) {
      entries.push({
        path: wtPath,
        head,
        branch,
        isMain: path.resolve(wtPath) === normalizedMain,
      });
    }
  }
  return entries;
}

export async function listGitWorktrees(workspacePath: string): Promise<readonly GitWorktreeEntry[]> {
  try {
    const { stdout } = await execFileAsync('git', ['worktree', 'list', '--porcelain'], {
      cwd: workspacePath,
      env: cleanGitEnv(),
      timeout: 8000,
    });
    return parseGitWorktreePorcelain(stdout, workspacePath);
  } catch {
    return [];
  }
}

export async function createGitWorktree(
  workspacePath: string,
  rawBranch: string,
): Promise<GitWorktreeActionResult> {
  const branch = sanitizeBranchSegment(rawBranch);
  if (!branch) {
    return { ok: false, message: 'Branch name is required' };
  }
  const folderSlug = branch.replace(/\//g, '--');
  const worktreesRoot = path.join(workspacePath, '.zavorth', 'worktrees');
  const targetDir = path.join(worktreesRoot, folderSlug);
  fs.mkdirSync(worktreesRoot, { recursive: true });

  try {
    await execFileAsync('git', ['worktree', 'add', '-b', branch, targetDir], {
      cwd: workspacePath,
      env: cleanGitEnv(),
      timeout: 15_000,
    });
    const worktrees = await listGitWorktrees(workspacePath);
    return {
      ok: true,
      message: `Created isolated worktree on branch ${branch}`,
      createdPath: targetDir,
      worktrees,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function mergeGitWorktreeBranch(
  workspacePath: string,
  branchName: string,
): Promise<GitWorktreeActionResult> {
  const branch = sanitizeBranchSegment(branchName);
  if (!branch) {
    return { ok: false, message: 'Branch name is required' };
  }
  try {
    const { stdout } = await execFileAsync('git', ['merge', '--no-ff', branch], {
      cwd: workspacePath,
      env: cleanGitEnv(),
      timeout: 20_000,
    });
    const worktrees = await listGitWorktrees(workspacePath);
    return {
      ok: true,
      message: stdout.trim() || `Merged ${branch}`,
      worktrees,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function removeGitWorktree(
  workspacePath: string,
  worktreePath: string,
  branchName?: string,
): Promise<GitWorktreeActionResult> {
  try {
    await execFileAsync('git', ['worktree', 'remove', '--force', worktreePath], {
      cwd: workspacePath,
      env: cleanGitEnv(),
      timeout: 15_000,
    });
    if (branchName) {
      const sanitized = sanitizeBranchSegment(branchName);
      if (sanitized) {
        await execFileAsync('git', ['branch', '-D', sanitized], {
          cwd: workspacePath,
          env: cleanGitEnv(),
          timeout: 8000,
        }).catch(() => undefined);
      }
    }
    const worktrees = await listGitWorktrees(workspacePath);
    return {
      ok: true,
      message: `Removed worktree ${path.basename(worktreePath)}`,
      worktrees,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
