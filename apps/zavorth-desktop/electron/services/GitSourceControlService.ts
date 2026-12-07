import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface GitActionResult {
  readonly ok: boolean;
  readonly message: string;
}

export interface GitBranchEntry {
  readonly name: string;
  readonly current: boolean;
}

export interface GitLineBlameInfo {
  readonly author: string;
  readonly summary: string;
  readonly commit: string;
}

function cleanGitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  delete env.GIT_OBJECT_DIRECTORY;
  delete env.GIT_ALTERNATE_OBJECT_DIRECTORIES;
  delete env.GIT_COMMON_DIR;
  delete env.GIT_PREFIX;
  delete env.GIT_AUTHOR_NAME;
  delete env.GIT_AUTHOR_EMAIL;
  delete env.GIT_AUTHOR_DATE;
  delete env.GIT_COMMITTER_NAME;
  delete env.GIT_COMMITTER_EMAIL;
  delete env.GIT_COMMITTER_DATE;
  return env;
}

export async function gitStageFile(workspacePath: string, filePath?: string): Promise<GitActionResult> {
  try {
    const args = filePath ? ['add', '--', filePath] : ['add', '-A'];
    await execFileAsync('git', args, { cwd: workspacePath, env: cleanGitEnv(), timeout: 10_000 });
    return { ok: true, message: filePath ? `Staged ${filePath}` : 'Staged all changes' };
  } catch (err: unknown) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export async function gitUnstageFile(workspacePath: string, filePath?: string): Promise<GitActionResult> {
  try {
    const args = filePath ? ['reset', 'HEAD', '--', filePath] : ['reset', 'HEAD'];
    await execFileAsync('git', args, { cwd: workspacePath, env: cleanGitEnv(), timeout: 10_000 });
    return { ok: true, message: filePath ? `Unstaged ${filePath}` : 'Unstaged all changes' };
  } catch (err: unknown) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export async function gitDiscardFile(workspacePath: string, filePath: string): Promise<GitActionResult> {
  if (!filePath.trim()) return { ok: false, message: 'File path is required' };
  try {
    await execFileAsync('git', ['checkout', '--', filePath], {
      cwd: workspacePath,
      env: cleanGitEnv(),
      timeout: 10_000,
    });
    return { ok: true, message: `Discarded changes in ${filePath}` };
  } catch (err: unknown) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export async function gitCommitStaged(workspacePath: string, message: string): Promise<GitActionResult> {
  const trimmed = message.trim();
  if (!trimmed) return { ok: false, message: 'Commit message is required' };
  try {
    const { stdout } = await execFileAsync('git', ['commit', '-m', trimmed], {
      cwd: workspacePath,
      env: cleanGitEnv(),
      timeout: 15_000,
    });
    return { ok: true, message: stdout.trim() || 'Committed successfully' };
  } catch (err: unknown) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export async function gitListBranches(workspacePath: string): Promise<readonly GitBranchEntry[]> {
  try {
    const { stdout } = await execFileAsync(
      'git',
      ['branch', '--format=%(refname:short)|%(HEAD)'],
      { cwd: workspacePath, env: cleanGitEnv(), timeout: 8000 },
    );
    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [name, head] = line.split('|');
        return { name: name || '', current: head === '*' };
      })
      .filter((b) => b.name.length > 0);
  } catch {
    return [];
  }
}

export async function gitCheckoutBranch(workspacePath: string, branchName: string): Promise<GitActionResult> {
  const trimmed = branchName.trim();
  if (!trimmed) return { ok: false, message: 'Branch name is required' };
  try {
    await execFileAsync('git', ['checkout', trimmed], {
      cwd: workspacePath,
      env: cleanGitEnv(),
      timeout: 12_000,
    });
    return { ok: true, message: `Switched to ${trimmed}` };
  } catch (err: unknown) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export async function gitBlameLine(
  workspacePath: string,
  filePath: string,
  line: number,
): Promise<GitLineBlameInfo | null> {
  if (!filePath.trim() || line < 1) return null;
  try {
    const { stdout } = await execFileAsync(
      'git',
      ['blame', '-L', `${line},${line}`, '--porcelain', '--', filePath],
      { cwd: workspacePath, env: cleanGitEnv(), timeout: 6000 },
    );
    const lines = stdout.split(/\r?\n/);
    const commit = (lines[0] || '').split(' ')[0]?.slice(0, 8) || '';
    let author = '';
    let summary = '';
    for (const l of lines) {
      if (l.startsWith('author ')) author = l.slice('author '.length).trim();
      else if (l.startsWith('summary ')) summary = l.slice('summary '.length).trim();
    }
    if (!author && !summary) return null;
    return { author: author || 'Unknown', summary, commit };
  } catch {
    return null;
  }
}
