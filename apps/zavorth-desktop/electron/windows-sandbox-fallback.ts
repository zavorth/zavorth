/**
 * Windows Chromium/Electron sandbox recovery.
 *
 * On some Windows hosts the GPU/renderer sandboxes die with
 * STATUS_BREAKPOINT (`0x80000003` / exit `-2147483645`) and Chromium
 * FATAL-exits before the UI is usable. Recovery ladder, win32 only:
 *
 * 1. ACL repair (installer-owned; helper included for that caller): grant
 *    `S-1-15-2-2` (ALL APPLICATION PACKAGES) RX on the install tree.
 * 2. `--no-sandbox`, enabled only on strong evidence: a signature-confirmed
 *    breakpoint death, or TWO consecutive mid-boot aborts.
 * 3. Sticky per app version, not forever: after an update the sandbox is
 *    re-probed once; if the re-probe aborts, back to fallback.
 *
 * Pure helpers stay injectable so tests never boot Electron or touch ACLs.
 */

import fs from 'node:fs';
import path from 'node:path';

export const WINDOWS_SANDBOX_MARKER_FILENAME = 'windows-sandbox-fallback.json';

/** Well-known SID for "ALL APPLICATION PACKAGES". */
export const ALL_APPLICATION_PACKAGES_SID = 'S-1-15-2-2';

/** STATUS_BREAKPOINT as a signed Win32 exit code. */
export const WINDOWS_SANDBOX_BREAKPOINT_EXIT = -2147483645;

/** Consecutive mid-boot aborts required before enabling --no-sandbox. */
export const BOOT_ABORTS_BEFORE_FALLBACK = 2;

export type SandboxMarkerState = 'booting' | 'fallback' | 'ok';
export type SandboxFallbackReason = 'gpu-breakpoint' | 'renderer-crash-loop' | 'boot-loop';

export interface SandboxMarker {
  readonly state: SandboxMarkerState;
  readonly reason?: SandboxFallbackReason;
  /** App version that entered fallback — a version change triggers a re-probe. */
  readonly version?: string;
  /** Consecutive aborted boots observed so far (state === 'booting'). */
  readonly bootAborts?: number;
  /** This boot is a sandbox re-probe after an app update. */
  readonly reprobe?: boolean;
}

export function sandboxMarkerPath(userDataDir: string): string {
  return path.join(String(userDataDir || ''), WINDOWS_SANDBOX_MARKER_FILENAME);
}

export function isWindowsSandboxBreakpointExit(exitCode: unknown): boolean {
  const n = Number(exitCode);

  if (!Number.isFinite(n)) {
    return false;
  }

  return n === WINDOWS_SANDBOX_BREAKPOINT_EXIT || n >>> 0 === 0x80000003;
}

export function alreadyHasNoSandbox(
  argv: readonly string[] = [],
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (Array.isArray(argv) && argv.some((arg) => arg === '--no-sandbox')) {
    return true;
  }

  const disable = String(env.ELECTRON_DISABLE_SANDBOX || '').trim().toLowerCase();
  return disable === '1' || disable === 'true' || disable === 'yes' || disable === 'on';
}

const FALLBACK_REASONS: readonly string[] = ['gpu-breakpoint', 'renderer-crash-loop', 'boot-loop'];

export function parseSandboxMarker(raw: unknown): SandboxMarker | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const state = record.state;

  if (state !== 'booting' && state !== 'fallback' && state !== 'ok') {
    return null;
  }

  const marker: { -readonly [K in keyof SandboxMarker]: SandboxMarker[K] } = { state };

  if (typeof record.reason === 'string' && FALLBACK_REASONS.includes(record.reason)) {
    marker.reason = record.reason as SandboxFallbackReason;
  }

  if (typeof record.version === 'string' && record.version) {
    marker.version = record.version;
  }

  const aborts = Number(record.bootAborts);

  if (Number.isInteger(aborts) && aborts > 0) {
    marker.bootAborts = aborts;
  }

  if (record.reprobe === true) {
    marker.reprobe = true;
  }

  return marker;
}

export function readSandboxMarker(
  userDataDir: string,
  deps: { readonly readFileSync?: (file: string, encoding: 'utf8') => string } = {},
): SandboxMarker | null {
  try {
    const raw = JSON.parse((deps.readFileSync ?? fs.readFileSync)(sandboxMarkerPath(userDataDir), 'utf8')) as unknown;
    return parseSandboxMarker(raw);
  } catch {
    return null;
  }
}

export function writeSandboxMarker(
  userDataDir: string,
  marker: SandboxMarker,
  deps: {
    readonly mkdirSync?: (dir: string, options: { recursive: boolean }) => void;
    readonly writeFileSync?: (file: string, data: string, encoding: 'utf8') => void;
  } = {},
): void {
  const dir = String(userDataDir || '');

  if (!dir) {
    return;
  }

  (deps.mkdirSync ?? fs.mkdirSync)(dir, { recursive: true });
  (deps.writeFileSync ?? fs.writeFileSync)(sandboxMarkerPath(dir), `${JSON.stringify(marker)}\n`, 'utf8');
}

export interface SandboxLaunchDecision {
  readonly enable: boolean;
  readonly reason: string | null;
  /** Marker to persist immediately, before GPU/sandbox children start. */
  readonly nextMarker: SandboxMarker;
}

export function fallbackMarker(reason: SandboxFallbackReason, appVersion?: string): SandboxMarker {
  return appVersion ? { state: 'fallback', reason, version: appVersion } : { state: 'fallback', reason };
}

/**
 * Single launch-time transition: decide whether this Windows launch
 * disables the Chromium sandbox AND what the marker becomes.
 *
 * - `booting` left behind → the prior launch aborted mid-boot. One abort
 *   is tolerated; the SECOND consecutive abort — or one abort during a
 *   post-update re-probe — engages the fallback.
 * - `fallback` is sticky within one app version; a version change
 *   re-probes once.
 * - A manual `--no-sandbox` launch is honored but NOT made sticky.
 */
export function decideWindowsSandboxLaunch(
  options: {
    readonly platform?: NodeJS.Platform | string;
    readonly argv?: readonly string[];
    readonly env?: NodeJS.ProcessEnv;
    readonly marker?: SandboxMarker | null;
    readonly appVersion?: string;
  } = {},
): SandboxLaunchDecision {
  const appVersion = String(options.appVersion || '');

  if ((options.platform ?? process.platform) !== 'win32') {
    return { enable: false, reason: null, nextMarker: { state: 'booting' } };
  }

  const argv = options.argv ?? process.argv;
  const env = options.env ?? process.env;
  const marker = options.marker ?? null;

  if (alreadyHasNoSandbox(argv, env)) {
    const nextMarker: SandboxMarker = marker?.state === 'fallback' ? marker : { state: 'booting' };
    return { enable: true, reason: 'already-enabled', nextMarker };
  }

  if (marker?.state === 'fallback') {
    if (marker.version && appVersion && marker.version !== appVersion) {
      return {
        enable: false,
        reason: null,
        nextMarker: { state: 'booting', reprobe: true, bootAborts: 0 },
      };
    }

    return {
      enable: true,
      reason: 'sticky-fallback',
      nextMarker: { ...marker, version: marker.version || appVersion || undefined },
    };
  }

  if (marker?.state === 'booting') {
    const abortsObserved = (marker.bootAborts ?? 0) + 1;

    if (marker.reprobe) {
      return { enable: true, reason: 'reprobe-failed', nextMarker: fallbackMarker('boot-loop', appVersion) };
    }

    if (abortsObserved >= BOOT_ABORTS_BEFORE_FALLBACK) {
      return { enable: true, reason: 'boot-loop', nextMarker: fallbackMarker('boot-loop', appVersion) };
    }

    return { enable: false, reason: null, nextMarker: { state: 'booting', bootAborts: abortsObserved } };
  }

  return { enable: false, reason: null, nextMarker: { state: 'booting' } };
}

/** After ready-to-show: keep sticky fallback when launched sandboxed-off,
 *  otherwise mark a clean boot. */
export function markerAfterSuccessfulBoot(options: {
  readonly fallbackActive: boolean;
  readonly reason?: SandboxFallbackReason;
  readonly appVersion?: string;
}): SandboxMarker {
  if (!options.fallbackActive) {
    return { state: 'ok' };
  }

  return fallbackMarker(options.reason ?? 'boot-loop', options.appVersion);
}

/** ACL repair only runs on evidence of trouble (prior abort or fallback). */
export function shouldAttemptAclRepair(marker: SandboxMarker | null | undefined): boolean {
  return marker?.state === 'booting' || marker?.state === 'fallback';
}

/** `icacls` argv granting ALL APPLICATION PACKAGES RX with inheritance. */
export function buildIcaclsGrantArgs(targetDir: string): string[] {
  return [String(targetDir), '/grant', `*${ALL_APPLICATION_PACKAGES_SID}:(OI)(CI)(RX)`, '/T', '/C', '/Q'];
}

export function grantAllApplicationPackagesAcl(
  targetDir: string,
  deps: {
    readonly platform?: NodeJS.Platform | string;
    readonly execFileSync?: (file: string, args: readonly string[], options?: object) => Buffer | string;
  } = {},
): { readonly ok: boolean; readonly error?: string } {
  if ((deps.platform ?? process.platform) !== 'win32') {
    return { ok: false };
  }

  const dir = String(targetDir || '').trim();

  if (!dir || typeof deps.execFileSync !== 'function') {
    return { ok: false, error: 'missing-target-or-exec' };
  }

  try {
    deps.execFileSync('icacls', buildIcaclsGrantArgs(dir), {
      windowsHide: true,
      timeout: 30_000,
      stdio: 'ignore',
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** True when a GPU child died with the breakpoint signature (one-shot relaunch). */
export function shouldRelaunchForGpuSandboxCrash(options: {
  readonly platform?: NodeJS.Platform | string;
  readonly details?: { readonly type?: string; readonly exitCode?: number | string } | null;
  readonly alreadyNoSandbox?: boolean;
  readonly relaunchAttempted?: boolean;
}): boolean {
  if ((options.platform ?? process.platform) !== 'win32') {
    return false;
  }

  if (options.alreadyNoSandbox || options.relaunchAttempted) {
    return false;
  }

  if (String(options.details?.type || '').toLowerCase() !== 'gpu') {
    return false;
  }

  return isWindowsSandboxBreakpointExit(options.details?.exitCode);
}

/** True when a renderer crash loop carries the breakpoint signature. */
export function shouldRelaunchForRendererSandboxCrashLoop(options: {
  readonly platform?: NodeJS.Platform | string;
  readonly reason?: string;
  readonly exitCode?: number | string;
  readonly alreadyNoSandbox?: boolean;
  readonly relaunchAttempted?: boolean;
}): boolean {
  if ((options.platform ?? process.platform) !== 'win32') {
    return false;
  }

  if (options.alreadyNoSandbox || options.relaunchAttempted) {
    return false;
  }

  if (String(options.reason || '') !== 'crashed') {
    return false;
  }

  return isWindowsSandboxBreakpointExit(options.exitCode);
}

export function buildNoSandboxRelaunchArgs(argv: readonly string[]): string[] {
  const args = (Array.isArray(argv) ? argv : []).filter((arg) => arg !== '--no-sandbox');
  args.push('--no-sandbox');
  return args;
}
