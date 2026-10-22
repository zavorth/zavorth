/**
 * ModeId — canonical mode identifiers (PLAN §8.5, NAMING §1).
 *
 * Format: `<namespace>/<slug>`, slug in ASCII kebab-case. Namespaces:
 *   core/*      — built-in, immutable, shipped by code only
 *   user/*      — created by the user (Phase 3 authoring)
 *   workspace/* — created by the workspace/team
 *   plugin/*    — provided by a plugin (future)
 *
 * A custom mode may `extends` a core mode but must never claim a `core/*` id.
 */
export const MODE_NAMESPACES = ['core', 'user', 'workspace', 'plugin'] as const;
export type ModeNamespace = (typeof MODE_NAMESPACES)[number];

const MODE_ID_PATTERN = /^[a-z][a-z0-9]*\/[a-z0-9]+(-[a-z0-9]+)*$/;

export type ModeId = string & { readonly __modeId: unique symbol };

/** Validate a raw mode id. Throws INVALID_SPEC on any deviation — no fallbacks. */
export function parseModeId(raw: string): ModeId {
  if (!MODE_ID_PATTERN.test(raw)) {
    throw new Error(`INVALID_SPEC: mode id "${raw}" must be <namespace>/<kebab-case-slug>`);
  }
  const namespace = raw.split('/')[0] as ModeNamespace;
  if (!MODE_NAMESPACES.includes(namespace)) {
    throw new Error(
      `INVALID_SPEC: mode id "${raw}" uses unknown namespace "${namespace}" (allowed: ${MODE_NAMESPACES.join(', ')})`,
    );
  }
  return raw as ModeId;
}

export function modeNamespace(id: ModeId): ModeNamespace {
  return id.split('/')[0] as ModeNamespace;
}

export function isCoreMode(id: ModeId): boolean {
  return modeNamespace(id) === 'core';
}

/** The source a spec declares must match the namespace it lives in. */
export function namespaceForSource(source: 'core' | 'user' | 'workspace'): ModeNamespace {
  switch (source) {
    case 'core':
      return 'core';
    case 'user':
      return 'user';
    case 'workspace':
      return 'workspace';
  }
}
