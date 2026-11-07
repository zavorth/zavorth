/**
 * Voice runtime root — where the runtime state of the dictation lives.
 *
 * The dictation keeps two things on the disk of the machine: the consent
 * grants and the receipts. Both live under `data/runtime/voice/`, beside the
 * rest of the runtime state, so the doctor that reads them reads the same
 * files the dictation wrote.
 *
 * That only holds when the desktop and the runtime agree on the root. They
 * do not agree by accident: the runtime resolves its own root from
 * `ZAVORTH_PROJECT_ROOT` or from the directory it runs in, while the desktop
 * is a different process with a different working directory. Guessing here
 * would write the proof of a dictation where nobody looks for it.
 *
 * So the root is resolved by ONE ladder, written down in one place, and it
 * mirrors the way the desktop already resolves the root of the runtime for
 * its updates (`resolveUpdateRoot`): the explicit override wins, then the
 * source checkout in development, then the canonical install.
 */

import path from 'node:path';

/** Everything the resolver reads. Injected so the ladder is provable. */
export type VoiceRuntimeRootSources = {
  /** The environment of the process. */
  env: Record<string, string | undefined>;
  /** The source checkout the desktop ships from. */
  sourceRepoRoot: string | null;
  /** The canonical install of the runtime. */
  activeRuntimeRoot: string | null;
  /** The profile home. Always present, and therefore the last rung. */
  zavorthHome: string | null;
  /** Whether a directory is a Zavorth runtime root. */
  isRuntimeRoot: (root: string) => boolean;
};

/**
 * Resolves the root where the runtime state of the dictation lives.
 *
 * The rungs, in order:
 *
 * 1. `ZAVORTH_PROJECT_ROOT` — the override the runtime itself honors, and
 *    the backend inherits it from the same environment.
 * 2. The source checkout — development and source installs run the backend
 *    from there.
 * 3. The canonical install — the packaged and installed runtime.
 * 4. The profile home — always present, and therefore the last rung: it is
 *    where the profile lives, not where the runtime lives.
 *
 * Returns undefined when nothing is known, and the caller then lets the
 * runtime resolve its own root instead of inventing one.
 */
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
