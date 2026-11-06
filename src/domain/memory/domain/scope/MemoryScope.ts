/**
 * Memory scope — the stable identity a memory belongs to.
 *
 * A scope is an identity, never a path. Renaming or moving the project folder
 * must not create a new scope, so the identity is the project id (or the
 * repository signature) and the absolute path is only a resolution hint.
 * "No scope" is an illegal state: an unscoped memory would be visible to every
 * project of the user, which is exactly the leak this layer exists to remove.
 */

import { createHash } from 'node:crypto';

export type MemoryScopeLevel = 'session' | 'anchor' | 'profile';

export type MemoryScopeIdentityKind = 'profile' | 'project' | 'repository' | 'path';

export type MemoryScopeIdentity =
  | { readonly kind: 'profile'; readonly profileId: string }
  | { readonly kind: 'project'; readonly profileId: string; readonly projectId: string }
  | { readonly kind: 'repository'; readonly profileId: string; readonly repositorySignature: string }
  | { readonly kind: 'path'; readonly profileId: string; readonly pathHash: string };

export type MemoryScope = {
  readonly level: MemoryScopeLevel;
  readonly identity: MemoryScopeIdentity;
  /** Other identities this scope is known by (folder rename/move detection). */
  readonly aliases: readonly string[];
  /** Human-readable label for display only. Never part of identity. */
  readonly label: string;
  /**
   * Where the project lives on this machine. A hint for evidence gathering,
   * never part of the identity: the same project may be reached from another
   * folder, and the memory must follow the project, not the path.
   */
  readonly rootPath: string | null;
};

export class InvalidMemoryScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidMemoryScopeError';
  }
}

const requiredText = (value: string, field: string): string => {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new InvalidMemoryScopeError(`memory scope requires a non-empty ${field}`);
  }
  return trimmed;
};

const WINDOWS_ABSOLUTE_PATH = /^[a-zA-Z]:[\\/]/;
const WINDOWS_UNC_PATH = /^\\\\[^\\]+\\+[^\\]+/;

const isWindowsStylePath = (value: string): boolean =>
  WINDOWS_ABSOLUTE_PATH.test(value) || WINDOWS_UNC_PATH.test(value);

/**
 * Normalizes an absolute path into a canonical form: unified separators,
 * resolved `.`/`..` segments, no trailing separator. Case is preserved on
 * POSIX (where it is significant) and lowered for Windows paths (where the
 * filesystem is case-insensitive), so two spellings of one folder hash alike
 * while genuinely different folders never collide.
 */
export const normalizeAbsolutePath = (value: string): string => {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new InvalidMemoryScopeError('memory scope requires a non-empty absolute path');
  }

  const withSlashes = trimmed.replace(/\\/g, '/');
  const lowered = isWindowsStylePath(withSlashes) ? withSlashes.toLowerCase() : withSlashes;
  const segments = lowered.split('/').filter((segment) => segment.length > 0 && segment !== '.');

  const resolved: string[] = [];
  for (const segment of segments) {
    if (segment === '..') {
      if (resolved.length === 0) {
        throw new InvalidMemoryScopeError(`memory scope path escapes its root: ${trimmed}`);
      }
      resolved.pop();
      continue;
    }
    resolved.push(segment);
  }

  if (resolved.length === 0) {
    throw new InvalidMemoryScopeError(`memory scope path is not an absolute path: ${trimmed}`);
  }

  const isUnc = withSlashes.startsWith('//');
  if (isUnc) {
    return `//${resolved.join('/')}`;
  }
  const hasDriveLetter = /^[a-z]:$/.test(resolved[0] ?? '');
  return hasDriveLetter ? resolved.join('/') : `/${resolved.join('/')}`;
};

export const hashPath = (value: string): string => {
  const normalized = normalizeAbsolutePath(value);
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
};

const identityFingerprint = (identity: MemoryScopeIdentity): string => {
  switch (identity.kind) {
    case 'profile':
      return `profile:${identity.profileId}`;
    case 'project':
      return `project:${identity.profileId}/${identity.projectId}`;
    case 'repository':
      return `repo:${identity.profileId}/${identity.repositorySignature}`;
    case 'path':
      return `path:${identity.profileId}/${identity.pathHash}`;
  }
};

/**
 * The identity of a scope, as it is persisted beside the facts that belong to
 * it. It never carries the level: the level is the rung of the ladder, not
 * the identity of the project the fact is about.
 */
export const scopeIdentityOf = (identity: MemoryScopeIdentity): string =>
  identityFingerprint(identity);

const sameIdentity = (left: MemoryScopeIdentity, right: MemoryScopeIdentity): boolean =>
  left.kind === right.kind && identityFingerprint(left) === identityFingerprint(right);

const buildScope = (input: {
  level: MemoryScopeLevel;
  identity: MemoryScopeIdentity;
  aliases?: readonly string[];
  label?: string;
  rootPath?: string | null;
}): MemoryScope => ({
  level: input.level,
  identity: input.identity,
  aliases: Object.freeze([...(input.aliases ?? [])].filter((alias) => alias.trim().length > 0)),
  label: input.label?.trim() || identityFingerprint(input.identity),
  rootPath: input.rootPath?.trim() || null,
});

export const createProfileScope = (input: { profileId: string; label?: string }): MemoryScope =>
  buildScope({
    level: 'profile',
    identity: { kind: 'profile', profileId: requiredText(input.profileId, 'profileId') },
    label: input.label,
  });

export const createProjectScope = (input: {
  profileId: string;
  projectId: string;
  rootPath?: string | null;
  label?: string;
}): MemoryScope =>
  buildScope({
    level: 'anchor',
    identity: {
      kind: 'project',
      profileId: requiredText(input.profileId, 'profileId'),
      projectId: requiredText(input.projectId, 'projectId'),
    },
    rootPath: input.rootPath ?? null,
    label: input.label,
  });

export const createRepositoryScope = (input: {
  profileId: string;
  repositorySignature: string;
  rootPath?: string | null;
  label?: string;
}): MemoryScope =>
  buildScope({
    level: 'anchor',
    identity: {
      kind: 'repository',
      profileId: requiredText(input.profileId, 'profileId'),
      repositorySignature: requiredText(input.repositorySignature, 'repositorySignature'),
    },
    rootPath: input.rootPath ?? null,
    label: input.label,
  });

export const createPathScope = (input: {
  profileId: string;
  absolutePath: string;
  level?: MemoryScopeLevel;
  knownPathHashes?: readonly string[];
  label?: string;
}): MemoryScope =>
  buildScope({
    level: input.level ?? 'anchor',
    identity: {
      kind: 'path',
      profileId: requiredText(input.profileId, 'profileId'),
      pathHash: hashPath(input.absolutePath),
    },
    aliases: input.knownPathHashes,
    rootPath: input.absolutePath,
    label: input.label,
  });

/**
 * Raw identifying token of an identity, without profile or kind prefix. An
 * alias refers to this token: a moved folder is known by the hash of the path
 * it used to live at. The profile is checked separately so a same-named project
 * in another profile can never be reunited through an alias.
 */
const identityToken = (identity: MemoryScopeIdentity): string => {
  switch (identity.kind) {
    case 'profile':
      return identity.profileId;
    case 'project':
      return identity.projectId;
    case 'repository':
      return identity.repositorySignature;
    case 'path':
      return identity.pathHash;
  }
};

/**
 * Stable, comparable identity of a scope. Never derived from the label. The
 * level is part of it: a session-level scope is an ephemeral scratch space and
 * must never collide with the persisted anchor scope of the same folder.
 */
export const canonicalScopeId = (scope: MemoryScope): string =>
  `${identityFingerprint(scope.identity)}@${scope.level}`;

/**
 * Two scopes are the same when their identities match, or when one is a known
 * alias of the other. Aliases are what keeps a moved folder on the same scope
 * instead of silently starting a new one. Matching is level-agnostic because a
 * rename does not change what the memory is for, but never crosses profiles.
 */
export const scopesMatch = (left: MemoryScope, right: MemoryScope): boolean => {
  if (sameIdentity(left.identity, right.identity)) {
    return true;
  }
  if (left.identity.profileId !== right.identity.profileId) {
    return false;
  }
  const leftToken = identityToken(left.identity);
  const rightToken = identityToken(right.identity);
  return left.aliases.includes(rightToken) || right.aliases.includes(leftToken);
};

export const withAlias = (scope: MemoryScope, aliasIdentity: string): MemoryScope =>
  buildScope({
    level: scope.level,
    identity: scope.identity,
    aliases: [...scope.aliases, aliasIdentity],
    rootPath: scope.rootPath,
    label: scope.label,
  });

export const serializeScope = (scope: MemoryScope): string =>
  JSON.stringify({
    level: scope.level,
    identity: scope.identity,
    aliases: scope.aliases,
    label: scope.label,
    rootPath: scope.rootPath,
  });

/** A canonical scope id read back into the identity it stands for. */
export type ParsedMemoryScope = {
  readonly identity: MemoryScopeIdentity;
  readonly level: MemoryScopeLevel;
};

const isScopeLevel = (value: string): value is MemoryScopeLevel =>
  value === 'session' || value === 'anchor' || value === 'profile';

/**
 * Reads a canonical scope id back into the identity it stands for.
 *
 * The canonical id is the persisted form of a scope, so a service that only
 * holds the id (a row read from the database, a scope carried in a receipt)
 * can still know which project and which profile it belongs to. An id that
 * does not follow the format yields null instead of a guessed identity.
 */
export const parseScopeId = (scopeId: string): ParsedMemoryScope | null => {
  const trimmed = String(scopeId ?? '').trim();
  const separator = trimmed.lastIndexOf('@');
  if (separator <= 0 || separator === trimmed.length - 1) {
    return null;
  }

  const fingerprint = trimmed.slice(0, separator);
  const level = trimmed.slice(separator + 1);
  if (!isScopeLevel(level)) {
    return null;
  }

  const colon = fingerprint.indexOf(':');
  if (colon <= 0) {
    return null;
  }

  const kind = fingerprint.slice(0, colon);
  const rest = fingerprint.slice(colon + 1);

  if (kind === 'profile') {
    return rest ? { identity: { kind: 'profile', profileId: rest }, level } : null;
  }

  const slash = rest.indexOf('/');
  if (slash <= 0 || slash === rest.length - 1) {
    return null;
  }
  const profileId = rest.slice(0, slash);
  const token = rest.slice(slash + 1);

  if (kind === 'project') {
    return { identity: { kind: 'project', profileId, projectId: token }, level };
  }
  if (kind === 'repo') {
    return { identity: { kind: 'repository', profileId, repositorySignature: token }, level };
  }
  if (kind === 'path') {
    return { identity: { kind: 'path', profileId, pathHash: token }, level };
  }
  return null;
};

const isIdentity = (value: unknown): value is MemoryScopeIdentity => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.profileId !== 'string' || candidate.profileId.trim().length === 0) {
    return false;
  }
  switch (candidate.kind) {
    case 'profile':
      return true;
    case 'project':
      return typeof candidate.projectId === 'string' && candidate.projectId.trim().length > 0;
    case 'repository':
      return typeof candidate.repositorySignature === 'string' && candidate.repositorySignature.trim().length > 0;
    case 'path':
      return typeof candidate.pathHash === 'string' && candidate.pathHash.trim().length > 0;
    default:
      return false;
  }
};

export const parseScope = (payload: string): MemoryScope => {
  let raw: unknown;
  try {
    raw = JSON.parse(payload);
  } catch {
    throw new InvalidMemoryScopeError('memory scope payload is not valid JSON');
  }

  if (typeof raw !== 'object' || raw === null) {
    throw new InvalidMemoryScopeError('memory scope payload is not an object');
  }

  const candidate = raw as Record<string, unknown>;
  if (candidate.level !== 'session' && candidate.level !== 'anchor' && candidate.level !== 'profile') {
    throw new InvalidMemoryScopeError('memory scope payload has an unknown level');
  }
  if (!isIdentity(candidate.identity)) {
    throw new InvalidMemoryScopeError('memory scope payload has an invalid identity');
  }

  const aliases = Array.isArray(candidate.aliases)
    ? candidate.aliases.filter((alias): alias is string => typeof alias === 'string')
    : [];

  return buildScope({
    level: candidate.level,
    identity: candidate.identity,
    aliases,
    label: typeof candidate.label === 'string' ? candidate.label : undefined,
  });
};
