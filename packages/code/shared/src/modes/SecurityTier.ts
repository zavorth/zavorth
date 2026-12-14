/**
 * SecurityTier — the permission axis of the mode system (PLAN §10, NAMING §2).
 *
 * A tier answers "how much may this execution touch?" It replaces the legacy
 * `OperationalMode` enum (Phase 4 migration). A mode *requests* a tier; the
 * effective tier is the intersection of every policy ceiling — least privilege
 * wins.
 *
 * Note: `execute` intentionally replaces the legacy `BUILD` name. "build" is
 * already a mode id (`core/build`); the tier describes the permission, not the
 * workflow.
 */
export enum SecurityTier {
  ReadOnly = 'read-only',
  Workspace = 'workspace',
  Execute = 'execute',
  Privileged = 'privileged',
}

/** Ascending privilege rank. Used to compute intersections. */
export const TIER_RANK: Readonly<Record<SecurityTier, number>> = {
  [SecurityTier.ReadOnly]: 0,
  [SecurityTier.Workspace]: 1,
  [SecurityTier.Execute]: 2,
  [SecurityTier.Privileged]: 3,
};

/** The stable capability vocabulary a tier grants, transitively. */
export const TIER_CAPABILITIES: Readonly<Record<SecurityTier, readonly string[]>> = {
  [SecurityTier.ReadOnly]: ['read_files', 'search_files', 'analyze_code', 'read_git_history', 'network_read'],
  [SecurityTier.Workspace]: [
    'read_files',
    'search_files',
    'analyze_code',
    'read_git_history',
    'network_read',
    'write_files',
    'write_plan_file',
  ],
  [SecurityTier.Execute]: [
    'read_files',
    'search_files',
    'analyze_code',
    'read_git_history',
    'network_read',
    'write_files',
    'write_plan_file',
    'execute_commands',
    'run_tests',
    'delegate',
  ],
  [SecurityTier.Privileged]: [
    'read_files',
    'search_files',
    'analyze_code',
    'read_git_history',
    'network_read',
    'write_files',
    'write_plan_file',
    'execute_commands',
    'run_tests',
    'delegate',
    'network',
    'network_egress',
    'delete',
  ],
};

/** The tier every policy ceiling resolves to when two tiers intersect. */
export function leastTier(a: SecurityTier, b: SecurityTier): SecurityTier {
  return TIER_RANK[a] <= TIER_RANK[b] ? a : b;
}

/** Whether the tier grants the capability (directly or transitively). */
export function tierGrants(tier: SecurityTier, capability: string): boolean {
  return TIER_CAPABILITIES[tier].includes(capability);
}

/** Parse a raw tier value. Throws instead of guessing — no rigid fallbacks. */
export function parseSecurityTier(raw: string): SecurityTier {
  const values = Object.values(SecurityTier) as string[];
  if (!values.includes(raw)) {
    throw new Error(`INVALID_SPEC: unknown security tier "${raw}"`);
  }
  return raw as SecurityTier;
}
