/**
 * Sentinel supervision policy.
 *
 * The sentinel is the agent's security authority, and it can either live in
 * its own process (isolated from the agent it guards, able to kill it) or
 * inside the agent process (cheap, survives no crash).
 *
 * This section decides which. The answer is read once, at boot, before any
 * consumer asks for the harness - so one host has one answer, not one per
 * subsystem.
 */

/** How the sentinel daemon is supervised. */
export type SentinelSupervisionMode = 'auto' | 'out-of-process' | 'in-process';

const MODES: readonly SentinelSupervisionMode[] = ['auto', 'out-of-process', 'in-process'];

const TRUTHY = new Set(['1', 'true', 'yes', 'on']);

/**
 * Parses a raw mode value into a supported mode.
 *
 * An unknown value falls back to `auto` rather than throwing: a typo in a
 * boot-time environment variable must not take the host down, and `auto`
 * still picks the isolated mode. The caller can see the effective value.
 */
function parseSentinelSupervisionMode(raw: string | undefined): SentinelSupervisionMode {
  const normalized = String(raw ?? '').trim().toLowerCase();
  if (!normalized) return 'auto';
  return (MODES as readonly string[]).includes(normalized) ? (normalized as SentinelSupervisionMode) : 'auto';
}

/** Whether a raw flag asks for the local, in-process supervisor. */
function isInProcessEscapeSet(raw: string | undefined): boolean {
  return TRUTHY.has(String(raw ?? '').trim().toLowerCase());
}

/**
 * Builds the effective supervision mode.
 *
 * The explicit mode wins; the documented `ZAVORTH_SENTINEL_IN_PROCESS` escape
 * forces the local supervisor for a host that cannot spawn a child process.
 */
export function resolveSentinelSupervisionMode(env: NodeJS.ProcessEnv = process.env): SentinelSupervisionMode {
  if (isInProcessEscapeSet(env.ZAVORTH_SENTINEL_IN_PROCESS)) return 'in-process';
  return parseSentinelSupervisionMode(env.ZAVORTH_SENTINEL_SUPERVISION_MODE);
}

export interface SentinelConfig {
  readonly sentinelSupervisionMode: SentinelSupervisionMode;
}

export function buildSentinelConfig(env: NodeJS.ProcessEnv = process.env): SentinelConfig {
  return { sentinelSupervisionMode: resolveSentinelSupervisionMode(env) };
}
