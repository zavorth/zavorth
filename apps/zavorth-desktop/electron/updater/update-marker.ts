/**
 * In-app update mutual-exclusion marker.
 *
 * The updater writes the update-in-progress marker under the Zavorth home
 * dir for the whole duration of an `--update` run. The body is two lines:
 * the updater's pid and the unix-seconds it started.
 *
 * Why: if the user relaunches the desktop mid-update, a fresh instance must
 * NOT spawn its own local backend into the tree the updater is rewriting.
 * The desktop gates startup on this marker and parks until the update
 * finishes; a stale marker self-heals by age so a wedged updater cannot
 * brick launches forever.
 *
 * Pure-ish: file I/O against the given path, plus injectable pid probe and
 * clock for tests.
 */

import fs from 'node:fs';
import path from 'node:path';

// Even with a live-looking PID, never treat a marker older than this as a
// live update (pid reuse makes the ceiling necessary).
export const UPDATE_MARKER_MAX_AGE_MS = 20 * 60 * 1000;

export const UPDATE_MARKER_FILENAME = '.zavorth-update-in-progress';

export function markerPath(zavorthHome: string): string {
  return path.join(zavorthHome, UPDATE_MARKER_FILENAME);
}

export type PidKill = (pid: number, signal: number) => boolean;

/** True only if a host process with this pid is currently alive. Signal 0
 *  probes existence/permission only: ESRCH => dead, EPERM => alive. */
export function isPidAlive(pid: number, kill: PidKill = process.kill.bind(process)): boolean {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }

  try {
    kill(pid, 0);
    return true;
  } catch (error) {
    return Boolean(error && (error as { code?: unknown }).code === 'EPERM');
  }
}

export interface LiveUpdateMarker {
  readonly pid: number;
  readonly ageMs: number;
}

export interface ReadLiveUpdateMarkerOptions {
  readonly kill?: PidKill;
  readonly now?: () => number;
  readonly maxAgeMs?: number;
}

/**
 * Read + interpret the marker. Returns `{pid, ageMs}` only when an update
 * is genuinely still running; returns null for absent/unreadable/malformed/
 * dead/stale, and deletes a stale file so it cannot strand future launches.
 */
export function readLiveUpdateMarker(
  zavorthHome: string,
  { kill, now = Date.now, maxAgeMs = UPDATE_MARKER_MAX_AGE_MS }: ReadLiveUpdateMarkerOptions = {},
): LiveUpdateMarker | null {
  const file = markerPath(zavorthHome);
  let raw: string;

  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }

  const [pidLine, startedLine] = String(raw).split('\n');
  const pid = Number.parseInt((pidLine || '').trim(), 10);
  const startedAt = Number.parseInt((startedLine || '').trim(), 10);
  const ageMs = Number.isFinite(startedAt) ? now() - startedAt * 1000 : Infinity;
  const alive = Number.isInteger(pid) && isPidAlive(pid, kill);

  if (!alive || ageMs > maxAgeMs) {
    try {
      fs.unlinkSync(file);
    } catch {
      void 0;
    }
    return null;
  }

  return { pid, ageMs };
}

export interface WriteUpdateMarkerOptions {
  readonly kill?: PidKill;
  readonly now?: () => number;
  readonly maxAgeMs?: number;
  readonly startedAt?: number;
}

/**
 * Write the marker from the desktop just after spawning the detached
 * updater. A live holder's original timestamp is preserved across
 * hand-offs so retries cannot keep resetting the 20-minute ceiling.
 * Best-effort: an unwritable marker proceeds anyway (the updater writes
 * its own when it starts work).
 */
export function writeUpdateMarker(zavorthHome: string, pid: number, options: WriteUpdateMarkerOptions = {}): void {
  const { kill, now = Date.now, maxAgeMs = UPDATE_MARKER_MAX_AGE_MS, startedAt } = options;
  const file = markerPath(zavorthHome);
  const nowMs = now();
  const owner = readLiveUpdateMarker(zavorthHome, { kill, maxAgeMs, now: () => nowMs });

  const acquiredAt =
    typeof startedAt === 'number' && Number.isInteger(startedAt)
      ? startedAt
      : owner
        ? Math.floor((nowMs - owner.ageMs) / 1000)
        : Math.floor(nowMs / 1000);

  try {
    fs.writeFileSync(file, `${pid}\n${acquiredAt}\n`, 'utf8');
  } catch {
    void 0;
  }
}

export interface UpdateHandoffConflict {
  readonly pid: number;
  readonly ageMs: number;
  readonly message: string;
}

/**
 * Whether a NEW hand-off must be refused because a different, already-alive
 * updater owns the marker. Returns the live foreign owner, or null when it
 * is safe to spawn (no marker, or the existing one self-heals as stale).
 */
export function updateHandoffConflict(
  zavorthHome: string,
  options: ReadLiveUpdateMarkerOptions = {},
): UpdateHandoffConflict | null {
  const owner = readLiveUpdateMarker(zavorthHome, options);

  if (!owner) {
    return null;
  }

  const mins = Math.floor(owner.ageMs / 60_000);
  const secs = Math.floor((owner.ageMs % 60_000) / 1000);
  const elapsed = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;

  return {
    pid: owner.pid,
    ageMs: owner.ageMs,
    message: `An update is already running (PID ${owner.pid}, started ${elapsed} ago). Wait for it to finish, then try again.`,
  };
}
