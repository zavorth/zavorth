export type CanonicalIsolationMode =
  | 'direct'
  | 'temp-worktree'
  | 'docker'
  | 'wsl'
  | 'desktop'
  | 'microvm'
  | 'wasm'
  | 'external-sandbox';

const CANONICAL_MODES: readonly CanonicalIsolationMode[] = [
  'direct',
  'temp-worktree',
  'docker',
  'wsl',
  'desktop',
  'microvm',
  'wasm',
  'external-sandbox',
];

const LEGACY_TO_CANONICAL: Readonly<Record<string, CanonicalIsolationMode>> = {
  sandbox: 'temp-worktree',
  firecracker: 'microvm',
};

export function isCanonicalIsolationMode(value: string): value is CanonicalIsolationMode {
  return (CANONICAL_MODES as readonly string[]).includes(value);
}

export function toCanonicalIsolationMode(value: string): CanonicalIsolationMode {
  if (isCanonicalIsolationMode(value)) return value;
  const mapped = LEGACY_TO_CANONICAL[value];
  if (mapped) return mapped;
  throw new Error(`Unknown isolation mode: ${value}. Refusing to downgrade silently.`);
}

export function canonicalIsolationModes(): readonly CanonicalIsolationMode[] {
  return [...CANONICAL_MODES];
}
