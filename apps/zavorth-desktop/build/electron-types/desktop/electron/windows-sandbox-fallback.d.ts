/**
 * Windows Chromium/Electron sandbox recovery for #38216.
 *
 * On some Windows hosts the GPU/renderer sandboxes die with STATUS_BREAKPOINT
 * (`0x80000003` / exit `-2147483645`). Chromium then FATAL-exits
 * ("GPU process isn't usable. Goodbye.") before the UI is usable.
 *
 * Recovery ladder, all scoped to win32:
 *
 * 1. ACL repair (first line): grant `S-1-15-2-2` (ALL APPLICATION PACKAGES)
 *    RX on the install tree. A missing ACE plus orphan AppContainer SIDs is a
 *    known Chromium CHECK failure (electron/electron#51761). Runs at install
 *    time, and again at launch ONLY when the marker shows a prior aborted
 *    boot — never on healthy launches (icacls /T recursion is not free).
 * 2. `--no-sandbox` (second line): enabled only on strong evidence —
 *    a signature-confirmed GPU/renderer breakpoint death, or TWO consecutive
 *    mid-boot aborts (a single abort can be a task-manager kill or power
 *    loss; the reported failure mode is a deterministic 100% crash loop).
 * 3. The fallback is sticky per app version, not forever: after an update
 *    the sandbox is re-probed once (a new Electron or an installer-applied
 *    ACL grant may have fixed the host). If the re-probe boot aborts, the
 *    next launch goes straight back to `--no-sandbox`.
 *
 * Pure helpers stay injectable so tests never boot Electron or touch real ACLs.
 */
import fs from 'node:fs';
export declare const WINDOWS_SANDBOX_MARKER_FILENAME = "windows-sandbox-fallback.json";
/** Well-known SID for "ALL APPLICATION PACKAGES". */
export declare const ALL_APPLICATION_PACKAGES_SID = "S-1-15-2-2";
/** STATUS_BREAKPOINT as a signed Win32 exit code (WER / Chromium). */
export declare const WINDOWS_SANDBOX_BREAKPOINT_EXIT = -2147483645;
/** Consecutive mid-boot aborts required before enabling --no-sandbox. */
export declare const BOOT_ABORTS_BEFORE_FALLBACK = 2;
export type SandboxMarkerState = 'booting' | 'fallback' | 'ok';
export type SandboxFallbackReason = 'gpu-breakpoint' | 'renderer-crash-loop' | 'boot-loop';
export interface SandboxMarker {
    state: SandboxMarkerState;
    /** Why the fallback engaged (state === 'fallback'). */
    reason?: SandboxFallbackReason;
    /** App version that entered fallback — a version change triggers a re-probe. */
    version?: string;
    /** Consecutive aborted boots observed so far (state === 'booting'). */
    bootAborts?: number;
    /** This boot is a sandbox re-probe after an app update; an abort returns
     *  straight to fallback instead of restarting the two-strike count. */
    reprobe?: boolean;
}
export declare function sandboxMarkerPath(userDataDir: string): string;
export declare function isWindowsSandboxBreakpointExit(exitCode: unknown): boolean;
export declare function alreadyHasNoSandbox(argv?: readonly string[], env?: NodeJS.ProcessEnv): boolean;
export declare function parseSandboxMarker(raw: unknown): SandboxMarker | null;
export declare function readSandboxMarker(userDataDir: string, { readFileSync }?: {
    readFileSync?: typeof fs.readFileSync;
}): SandboxMarker | null;
export declare function writeSandboxMarker(userDataDir: string, marker: SandboxMarker, { mkdirSync, writeFileSync }?: {
    mkdirSync?: typeof fs.mkdirSync;
    writeFileSync?: typeof fs.writeFileSync;
}): void;
export interface SandboxLaunchDecision {
    enable: boolean;
    reason: string | null;
    /** Marker to persist immediately, before GPU/sandbox children start. */
    nextMarker: SandboxMarker;
}
/**
 * Single launch-time transition: decide whether this Windows launch disables
 * the Chromium sandbox AND what the marker becomes for crash-detection on the
 * next launch.
 *
 * - `booting` left behind → the prior launch aborted mid-boot. One abort is
 *   tolerated (could be a kill/power loss); the SECOND consecutive abort — or
 *   a single abort during a post-update re-probe — engages the fallback.
 * - `fallback` is sticky within one app version. A version change re-probes
 *   the sandbox once so a fixed host (new Electron, installer ACL repair)
 *   returns to full sandboxing instead of degrading forever.
 * - A manual `--no-sandbox` / ELECTRON_DISABLE_SANDBOX launch is honored but
 *   NOT made sticky: the marker keeps its normal lifecycle so the flag's
 *   removal restores the sandbox.
 */
export declare function decideWindowsSandboxLaunch(options?: {
    platform?: NodeJS.Platform | string;
    argv?: readonly string[];
    env?: NodeJS.ProcessEnv;
    marker?: SandboxMarker | null;
    appVersion?: string;
}): SandboxLaunchDecision;
export declare function fallbackMarker(reason: SandboxFallbackReason, appVersion?: string): SandboxMarker;
/**
 * After the main window reaches ready-to-show: keep the sticky fallback when
 * we launched with `--no-sandbox`, otherwise mark a clean boot so future
 * launches trust the sandbox again.
 */
export declare function markerAfterSuccessfulBoot(options: {
    fallbackActive: boolean;
    reason?: SandboxFallbackReason;
    appVersion?: string;
}): SandboxMarker;
/**
 * ACL repair is not free (`icacls /T` recurses the whole install tree), so it
 * only runs when there is evidence of trouble: a prior launch aborted
 * mid-boot, or the fallback already engaged. Healthy hosts never pay for it —
 * the installer already granted the ACE at install time.
 */
export declare function shouldAttemptAclRepair(marker: SandboxMarker | null | undefined): boolean;
/**
 * Build `icacls` argv that grants ALL APPLICATION PACKAGES RX with inheritance.
 * `/T` applies to existing children (win-unpacked DLLs); `/C` continues on
 * errors; `/Q` stays quiet for installer logs.
 */
export declare function buildIcaclsGrantArgs(targetDir: string): string[];
export declare function grantAllApplicationPackagesAcl(targetDir: string, { platform, execFileSync }?: {
    platform?: NodeJS.Platform | string;
    execFileSync?: (file: string, args: readonly string[], options?: object) => Buffer | string;
}): {
    ok: boolean;
    error?: string;
};
/**
 * True when a GPU child died with the #38216 breakpoint signature and we
 * should one-shot relaunch with `--no-sandbox` before Chromium FATAL-exits.
 */
export declare function shouldRelaunchForGpuSandboxCrash(options: {
    platform?: NodeJS.Platform | string;
    details?: {
        type?: string;
        exitCode?: number | string;
    } | null;
    alreadyNoSandbox?: boolean;
    relaunchAttempted?: boolean;
}): boolean;
/**
 * True when a renderer crash loop carries the sandbox breakpoint signature
 * and a one-shot `--no-sandbox` relaunch should replace the dead window
 * (#38216 renderer flavor; same recovery as #56726). Gated on the breakpoint
 * exit code so unrelated renderer crash loops (bad extension, OOM churn)
 * don't silently drop the sandbox.
 */
export declare function shouldRelaunchForRendererSandboxCrashLoop(options: {
    platform?: NodeJS.Platform | string;
    reason?: string;
    exitCode?: number | string;
    alreadyNoSandbox?: boolean;
    relaunchAttempted?: boolean;
}): boolean;
export declare function buildNoSandboxRelaunchArgs(argv: readonly string[]): string[];
