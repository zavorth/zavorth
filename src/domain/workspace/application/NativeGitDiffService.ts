import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface NativeGitDiffOptions {
  readonly timeoutMs?: number;
  readonly maxOutputBytes?: number;
  readonly contextLines?: number;
}

export interface NativeGitDiffResult {
  readonly ok: boolean;
  readonly patch: string;
  readonly truncated: boolean;
  readonly changedFiles: readonly string[];
  readonly elapsedMs: number;
  readonly error?: string;
}

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_OUTPUT_BYTES = 512 * 1024;

/**
 * Computes unified diffs off the Node/Electron event loop using native `git diff`
 * (`-z` NUL-delimited path parsing), preventing quadratic JS diff stalls on
 * large lockfiles or generated bundles.
 */
export async function computeNativeWorkspaceDiff(
  cwd: string,
  options: NativeGitDiffOptions = {},
): Promise<NativeGitDiffResult> {
  const startedAt = Date.now();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
  const contextLines = options.contextLines ?? 3;

  try {
    const namesRes = await execFileAsync('git', ['diff', '--name-only', '-z'], {
      cwd,
      timeout: timeoutMs,
      maxBuffer: maxOutputBytes,
      windowsHide: true,
    });
    const changedFiles = namesRes.stdout
      .split('\0')
      .map((entry) => entry.trim())
      .filter(Boolean);

    const patchRes = await execFileAsync('git', ['diff', `--unified=${contextLines}`], {
      cwd,
      timeout: timeoutMs,
      maxBuffer: maxOutputBytes * 2,
      windowsHide: true,
    });
    const rawPatch = patchRes.stdout;
    const truncated = Buffer.byteLength(rawPatch, 'utf8') > maxOutputBytes;
    const patch = truncated ? rawPatch.slice(0, maxOutputBytes) : rawPatch;

    return {
      ok: true,
      patch,
      truncated,
      changedFiles,
      elapsedMs: Date.now() - startedAt,
    };
  } catch (error: unknown) {
    return {
      ok: false,
      patch: '',
      truncated: false,
      changedFiles: [],
      elapsedMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Computes a unified diff between two arbitrary text snapshots via
 * `git diff --no-index`, without requiring a Git repository.
 */
export async function computeNativeTextDiff(
  beforeText: string,
  afterText: string,
  options: NativeGitDiffOptions = {},
): Promise<NativeGitDiffResult> {
  const startedAt = Date.now();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
  const contextLines = options.contextLines ?? 3;

  if (beforeText === afterText) {
    return {
      ok: true,
      patch: '',
      truncated: false,
      changedFiles: [],
      elapsedMs: Date.now() - startedAt,
    };
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-git-diff-'));
  const beforePath = path.join(tmpDir, 'before.txt');
  const afterPath = path.join(tmpDir, 'after.txt');

  try {
    fs.writeFileSync(beforePath, beforeText, 'utf8');
    fs.writeFileSync(afterPath, afterText, 'utf8');

    try {
      await execFileAsync(
        'git',
        ['diff', '--no-index', `--unified=${contextLines}`, '--', beforePath, afterPath],
        {
          timeout: timeoutMs,
          maxBuffer: maxOutputBytes * 2,
          windowsHide: true,
        },
      );
      return {
        ok: true,
        patch: '',
        truncated: false,
        changedFiles: [],
        elapsedMs: Date.now() - startedAt,
      };
    } catch (err: unknown) {
      const execErr = err as { readonly code?: number; readonly stdout?: string; readonly message?: string };
      // `git diff --no-index` exits with code 1 when differences are found.
      if (execErr.code === 1 && typeof execErr.stdout === 'string') {
        const raw = execErr.stdout;
        const truncated = Buffer.byteLength(raw, 'utf8') > maxOutputBytes;
        return {
          ok: true,
          patch: truncated ? raw.slice(0, maxOutputBytes) : raw,
          truncated,
          changedFiles: ['before.txt -> after.txt'],
          elapsedMs: Date.now() - startedAt,
        };
      }
      return {
        ok: false,
        patch: '',
        truncated: false,
        changedFiles: [],
        elapsedMs: Date.now() - startedAt,
        error: execErr.message ?? String(err),
      };
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
