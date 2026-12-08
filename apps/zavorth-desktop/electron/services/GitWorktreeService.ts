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
  readonly linkedSharedPaths?: readonly string[];
}

/**
 * Parses `worktree.sharedPaths` entries from a repository's `zavorth.yaml` or `zavorth.yml`.
 * Uses a minimal, dependency-free YAML block reader so Electron main process needs no extra runtime parser.
 */
export function readWorktreeSharedPaths(workspacePath: string): readonly string[] {
  const candidates = [path.join(workspacePath, 'zavorth.yaml'), path.join(workspacePath, 'zavorth.yml')];
  const configFile = candidates.find((p) => fs.existsSync(p));
  if (!configFile) return [];

  try {
    const lines = fs.readFileSync(configFile, 'utf8').split(/\r?\n/);
    let inWorktree = false;
    let inSharedPaths = false;
    const shared: string[] = [];

    for (const rawLine of lines) {
      const stripped = rawLine.replace(/#.*$/, '');
      if (!stripped.trim()) continue;
      const indent = rawLine.length - rawLine.trimStart().length;
      const trimmed = stripped.trim();

      if (indent === 0) {
        inWorktree = trimmed === 'worktree:';
        inSharedPaths = false;
        continue;
      }
      if (!inWorktree) continue;

      if (trimmed.startsWith('sharedPaths:')) {
        const inline = trimmed.slice('sharedPaths:'.length).trim();
        if (inline.startsWith('[') && inline.endsWith(']')) {
          const items = inline
            .slice(1, -1)
            .split(',')
            .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
            .filter(Boolean);
          shared.push(...items);
          inSharedPaths = false;
        } else {
          inSharedPaths = true;
        }
        continue;
      }

      if (inSharedPaths) {
        if (trimmed.startsWith('- ')) {
          const val = trimmed.slice(2).trim().replace(/^['"]|['"]$/g, '');
          if (val) shared.push(val);
        } else {
          inSharedPaths = false;
        }
      }
    }
    return shared;
  } catch {
    return [];
  }
}

/**
 * Idempotently links configured shared dependency directories (e.g. `node_modules`, `.venv`, `.cache`)
 * from the main workspace into an isolated worktree without escaping the workspace root.
 */
export function linkWorktreeSharedPaths(
  workspacePath: string,
  targetWorktreePath: string,
  explicitPaths?: readonly string[],
): readonly string[] {
  const sharedPaths = explicitPaths ?? readWorktreeSharedPaths(workspacePath);
  if (sharedPaths.length === 0) return [];

  const resolvedMain = path.resolve(workspacePath);
  const resolvedTarget = path.resolve(targetWorktreePath);
  const linked: string[] = [];

  for (const rawRel of sharedPaths) {
    const rel = rawRel.trim().replace(/^[\\/]+/, '');
    if (!rel || path.isAbsolute(rawRel) || rel.split(/[\\/]/).includes('..')) {
      continue;
    }
    const srcPath = path.resolve(resolvedMain, rel);
    const destPath = path.resolve(resolvedTarget, rel);
    if (!srcPath.startsWith(`${resolvedMain}${path.sep}`) || !destPath.startsWith(`${resolvedTarget}${path.sep}`)) {
      continue;
    }
    if (!fs.existsSync(srcPath) || fs.existsSync(destPath)) {
      continue;
    }
    try {
      const stat = fs.statSync(srcPath);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      const symlinkType: fs.symlink.Type = stat.isDirectory()
        ? process.platform === 'win32'
          ? 'junction'
          : 'dir'
        : 'file';
      fs.symlinkSync(srcPath, destPath, symlinkType);
      linked.push(rel);
    } catch {
      // Skip individual paths that cannot be linked (e.g., restricted file symlinks on Windows).
    }
  }

  return linked;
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
    const linkedSharedPaths = linkWorktreeSharedPaths(workspacePath, targetDir);
    const worktrees = await listGitWorktrees(workspacePath);
    return {
      ok: true,
      message:
        linkedSharedPaths.length > 0
          ? `Created isolated worktree on branch ${branch} (shared: ${linkedSharedPaths.join(', ')})`
          : `Created isolated worktree on branch ${branch}`,
      createdPath: targetDir,
      worktrees,
      linkedSharedPaths,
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
