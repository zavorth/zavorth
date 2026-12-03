/**
 * Zavorth Environment Facade — the only module allowed to touch process.env.
 *
 * The environment belongs to the config layer. A service, a channel, a tool
 * or a CLI surface asks this module for a value instead of reaching for
 * `process.env` itself, and the CI ratchet
 * (`config/env-boundary-ratchet.json`) fails the build when one of them
 * forgets.
 *
 * Two kinds of value live here:
 *   - platform facts — the home directory of the account, the executable
 *     search path: they belong to the machine, not to zavorth.yml;
 *   - environment entries — whatever the operator set in `.env`, read
 *     through an overlay when the caller already owns a resolved map.
 *
 * A named secret does not live here. A credential travels as a `SecretRef`
 * and is resolved by `credentials.ts`, which knows the precedence of every
 * source it accepts.
 */

/** An overlay of environment entries, as the CLI and the setup studio build them. */
export type EnvironmentOverlay = Readonly<Record<string, string | undefined>>;

/**
 * Reads one entry of the process environment.
 *
 * An absent entry and an empty one are the same answer, matching the
 * `process.env.X || default` convention the codebase uses everywhere. The
 * value itself is returned untouched: only the presence is decided here.
 */
export function envEntry(key: string): string | undefined {
  const raw = process.env[key];
  return raw === undefined || raw === '' ? undefined : raw;
}

/** Captures the process environment for a child process without exposing it to domain modules. */
export function environmentSnapshot(): NodeJS.ProcessEnv {
  return { ...process.env };
}

/**
 * Reads one entry, the overlay first and the process environment second.
 *
 * The overlay is what a CLI has already resolved for this run; it wins,
 * because it is the answer the operator gave. An overlay that carries
 * nothing for this key leaves the question to the process environment.
 */
export function envEntryFrom(overlay: EnvironmentOverlay | undefined, key: string): string | undefined {
  const resolved = overlay?.[key];
  if (resolved !== undefined && resolved !== '') {
    return resolved;
  }
  return envEntry(key);
}

/** Writes one entry into the process environment of this run. */
export function setEnvEntry(key: string, value: string): void {
  process.env[key] = value;
}

/** Removes one entry from the process environment of this run. */
export function clearEnvEntry(key: string): void {
  delete process.env[key];
}

/**
 * The home directory of the account running the process.
 *
 * `HOME` is the Unix name and `USERPROFILE` the Windows one; the first one
 * the platform sets wins, and a platform that sets neither leaves the
 * caller to decide what to do about it. An empty value counts as unset —
 * the convention the whole codebase reads an environment entry with.
 */
export function homeDirectory(): string | undefined {
  const home = process.env.HOME;
  if (home !== undefined && home !== '') {
    return home;
  }
  const userProfile = process.env.USERPROFILE;
  if (userProfile !== undefined && userProfile !== '') {
    return userProfile;
  }
  return undefined;
}
