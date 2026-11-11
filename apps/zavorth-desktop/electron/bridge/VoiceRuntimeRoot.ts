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
 * mirrors the way the desktop already resolves the root of the runtime:
 * the explicit override wins, then the source checkout in development, then
 * the canonical install, and the profile home closes the list.
 */

import path from 'node:path';

/** The filesystem the resolver reads. Injected so the ladder is provable. */
export type VoiceRuntimeRootFileSystem = {
  exists: (target: string) => boolean;
  readFile: (target: string) => string;
};

/** Everything the resolver reads. Injected so the ladder is provable. */
export type VoiceRuntimeRootSources = {
  /** The environment of the process. */
  env: Record<string, string | undefined>;
  /** The roots the desktop knows about, most specific first. */
  candidates: readonly string[];
  /** Whether a directory is a Zavorth runtime root. */
  isRuntimeRoot: (root: string) => boolean;
  /** The profile home. Always present, and therefore the last rung. */
  zavorthHome: string | null;
};

/**
 * Resolves the root where the runtime state of the dictation lives.
 *
 * The rungs, in order:
 *
 * 1. `ZAVORTH_PROJECT_ROOT` — the override the runtime itself honors.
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

  for (const candidate of sources.candidates) {
    const root = trimmed(candidate);
    if (root && sources.isRuntimeRoot(root)) {
      return path.resolve(root);
    }
  }

  const home = trimmed(sources.zavorthHome);
  if (home) {
    return path.resolve(home);
  }

  return undefined;
}

/**
 * Whether a directory is a Zavorth runtime root.
 *
 * Three markers, because the runtime is installed in three shapes: a source
 * checkout, a packaged install and a home that only carries the state.
 */
export function isZavorthRuntimeRoot(
  root: string,
  fileSystem: VoiceRuntimeRootFileSystem,
): boolean {
  // The root is resolved before the markers are looked up: the callers
  // hand over roots they found, and a root that means the same place must
  // answer the same way no matter how it was written.
  const resolved = path.resolve(root);

  if (fileSystem.exists(path.join(resolved, 'bin', 'zavorth.js'))) {
    return true;
  }
  if (fileSystem.exists(path.join(resolved, 'data', 'runtime', 'zavorth-runtime-state-bus.json'))) {
    return true;
  }

  const manifest = path.join(resolved, 'package.json');
  if (!fileSystem.exists(manifest)) {
    return false;
  }
  try {
    const parsed = JSON.parse(fileSystem.readFile(manifest)) as { name?: unknown };
    return parsed.name === 'zavorth';
  } catch {
    return false;
  }
}

/**
 * Walks up from a directory until it finds a runtime root.
 *
 * The walk is what keeps the desktop honest in every shape it runs: the
 * source checkout is found whatever the depth of the bundle, and a packaged
 * application that carries no runtime root finds none and lets the runtime
 * resolve its own.
 */
export function findSourceRuntimeRoot(
  startDirectory: string,
  fileSystem: VoiceRuntimeRootFileSystem,
  maxDepth = 8,
): string | null {
  let current = path.resolve(startDirectory);
  for (let depth = 0; depth < maxDepth; depth += 1) {
    if (isZavorthRuntimeRoot(current, fileSystem)) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return null;
}

const trimmed = (value: string | null | undefined): string | null => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text.length > 0 ? text : null;
};
