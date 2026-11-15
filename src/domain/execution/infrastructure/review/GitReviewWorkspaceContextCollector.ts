/**
 * Read-only workspace review context collected from git.
 *
 * The council, the governed review and the agent-review surface all need the
 * same thing: which files changed and what the change is. This module owns
 * that collection once — no caller re-implements git parsing — and every
 * command it runs is read-only (`git diff`). The command runner is injected,
 * so tests never touch a real repository and a different VCS can replace git
 * without touching any consumer.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { logger } from '../../../../logger.js';
import type { GovernedReviewContextFile } from './GovernedReviewTypes.js';

export type GitCommandResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

export type GitCommandRunner = (
  command: string,
  args: string[],
  options: { cwd: string },
) => Promise<GitCommandResult>;

export type ReviewWorkspaceContext = {
  files: GovernedReviewContextFile[];
  diffText: string;
  collectedFromGit: boolean;
};

const execFileAsync = promisify(execFile);

export const defaultGitCommandRunner: GitCommandRunner = async (command, args, options) => {
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd: options.cwd,
      maxBuffer: 8 * 1024 * 1024,
    });
    return { exitCode: 0, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') };
  } catch (error: unknown) {
    const err = error as { code?: number | string; stdout?: string; stderr?: string; message?: string };
    return {
      exitCode: typeof err.code === 'number' ? err.code : 1,
      stdout: String(err.stdout ?? ''),
      stderr: String(err.stderr ?? err.message ?? ''),
    };
  }
};

export function buildGitDiffArgs(baseRef?: string | null, targetRef?: string | null): string[] {
  const base = String(baseRef ?? '').trim();
  const target = String(targetRef ?? '').trim();
  if (base && target) {
    return ['diff', `${base}...${target}`];
  }
  if (base) {
    return ['diff', base];
  }
  return ['diff', 'HEAD'];
}

export function buildGitNameStatusArgs(baseRef?: string | null, targetRef?: string | null): string[] {
  return ['diff', '--name-status', ...buildGitDiffArgs(baseRef, targetRef).slice(1)];
}

export function parseGitFiles(nameStatus: string, numstat: string): GovernedReviewContextFile[] {
  const stats = new Map<string, { additions: number; deletions: number }>();
  for (const line of numstat.split(/\r?\n/)) {
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    stats.set(parts[2] || '', {
      additions: parseGitCount(parts[0]) ?? 0,
      deletions: parseGitCount(parts[1]) ?? 0,
    });
  }
  return nameStatus.split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/\t+/);
      const rawStatus = parts[0] || '';
      const filePath = parts.at(-1) || '';
      const stat = stats.get(filePath);
      return {
        path: filePath,
        status: normalizeGitStatus(rawStatus),
        additions: stat?.additions ?? 0,
        deletions: stat?.deletions ?? 0,
        language: inferLanguage(filePath),
      };
    })
    .filter((file) => file.path)
    .slice(0, 200);
}

/**
 * Collects the pending workspace change. A missing repository, an unborn HEAD
 * or any command failure degrades to an empty context — never to invented
 * files — and the caller decides what an empty review context means.
 */
export async function collectGitWorkspaceReviewContext(input: {
  workspace: string;
  baseRef?: string | null;
  targetRef?: string | null;
  runner?: GitCommandRunner;
}): Promise<ReviewWorkspaceContext> {
  const runner = input.runner || defaultGitCommandRunner;
  const empty: ReviewWorkspaceContext = { files: [], diffText: '', collectedFromGit: false };
  try {
    const diffArgs = buildGitDiffArgs(input.baseRef, input.targetRef);
    const [diff, nameStatus, numstat] = await Promise.all([
      runner('git', diffArgs, { cwd: input.workspace }),
      runner('git', buildGitNameStatusArgs(input.baseRef, input.targetRef), { cwd: input.workspace }),
      runner('git', ['diff', '--numstat', ...diffArgs.slice(1)], { cwd: input.workspace }),
    ]);
    if (diff.exitCode !== 0 || nameStatus.exitCode !== 0) {
      return empty;
    }
    return {
      files: parseGitFiles(nameStatus.stdout, numstat.stdout),
      diffText: diff.stdout,
      collectedFromGit: true,
    };
  } catch (error: unknown) {
    logger.warn('[ReviewContext] workspace diff collection failed', error);
    return empty;
  }
}

function parseGitCount(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : undefined;
}

function normalizeGitStatus(value: string): GovernedReviewContextFile['status'] {
  const code = String(value || '').charAt(0).toUpperCase();
  if (code === 'A') return 'added';
  if (code === 'D') return 'deleted';
  if (code === 'R') return 'renamed';
  if (code === 'M') return 'modified';
  return 'unknown';
}

function inferLanguage(filePath: string): string | undefined {
  const extension = filePath.includes('.') ? filePath.split('.').pop() : '';
  const language = String(extension || '').toLowerCase();
  return language || undefined;
}
