/**
 * Zavorth runtime-root resolution — ONE ladder, written down in one place.
 *
 * The voice dictation keeps its consent grants and receipts under the
 * runtime root, and the external-terminal backend resolves its command
 * from the same roots. Guessing here would write voice proof where nobody
 * looks for it, or launch a TUI from the wrong install.
 *
 * Rungs, in order:
 *  1. `ZAVORTH_PROJECT_ROOT` — the override the runtime itself honors.
 *  2. The source checkout — development runs the backend from there
 *     (only when it actually looks like a Zavorth source root).
 *  3. The canonical install (`<ZAVORTH_HOME>/agent`).
 *  4. The profile home — always present, therefore last.
 *
 * Returns undefined when nothing is known; callers then let the runtime
 * resolve its own root instead of inventing one.
 */

import fs from 'node:fs';
import path from 'node:path';

export interface RuntimeRootFsDeps {
  readonly fileExists?: (candidate: string) => boolean;
  readonly directoryExists?: (candidate: string) => boolean;
}

function defaultFileExists(candidate: string): boolean {
  try {
    return fs.statSync(candidate).isFile();
  } catch {
    return false;
  }
}

function defaultDirectoryExists(candidate: string): boolean {
  try {
    return fs.statSync(candidate).isDirectory();
  } catch {
    return false;
  }
}

/** True when `root` looks like a Zavorth runtime/source root. */
export function isZavorthSourceRoot(root: string | null | undefined, deps: RuntimeRootFsDeps = {}): boolean {
  if (!root) {
    return false;
  }

  const directoryExists = deps.directoryExists ?? defaultDirectoryExists;
  const fileExists = deps.fileExists ?? defaultFileExists;

  if (!directoryExists(root)) {
    return false;
  }

  return (
    fileExists(path.join(root, 'bin', 'zavorth.js')) ||
    fileExists(path.join(root, 'dist', 'index.js')) ||
    fileExists(path.join(root, 'src', 'index.ts')) ||
    (fileExists(path.join(root, 'package.json')) && fileExists(path.join(root, 'src', 'host.ts'))) ||
    fileExists(path.join(root, 'package.json'))
  );
}

/** Everything the resolver reads. Injected so the ladder is provable. */
export interface VoiceRuntimeRootSources {
  /** The environment of the process. */
  readonly env: Record<string, string | undefined>;
  /** The source checkout the desktop ships from. */
  readonly sourceRepoRoot: string | null;
  /** The canonical install of the runtime. */
  readonly activeRuntimeRoot: string | null;
  /** The profile home. Always present, and therefore the last rung. */
  readonly zavorthHome: string | null;
  /** Whether a directory is a Zavorth runtime root. */
  readonly isRuntimeRoot: (root: string) => boolean;
}

export function resolveVoiceRuntimeRoot(sources: VoiceRuntimeRootSources): string | undefined {
  const explicit = trimmed(sources.env.ZAVORTH_PROJECT_ROOT);
  if (explicit) {
    return path.resolve(explicit);
  }

  const sourceRoot = trimmed(sources.sourceRepoRoot);
  if (sourceRoot && sources.isRuntimeRoot(sourceRoot)) {
    return path.resolve(sourceRoot);
  }

  const activeRoot = trimmed(sources.activeRuntimeRoot);
  if (activeRoot && sources.isRuntimeRoot(activeRoot)) {
    return path.resolve(activeRoot);
  }

  const home = trimmed(sources.zavorthHome);
  if (home) {
    return path.resolve(home);
  }

  return undefined;
}

const trimmed = (value: string | null | undefined): string | null => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text.length > 0 ? text : null;
};
