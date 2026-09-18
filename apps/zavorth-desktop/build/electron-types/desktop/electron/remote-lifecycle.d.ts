/**
 * remote-lifecycle.ts
 *
 * Pure, electron-free remote Hermes dashboard lifecycle over SSH for Desktop
 * SSH remote mode. Composes an SshConnection (injected) with HTTP probes
 * through the established tunnel (injected fetch) and the served-token adoption
 * step (injected). Knows how to:
 *
 *   - locate the Hermes install on the remote (login-shell probe),
 *   - gate the remote platform to Linux/macOS via `uname`,
 *   - reuse an existing desktop-dedicated dashboard via a lockfile + an
 *     AUTHENTICATED /api/status probe (pid liveness alone is insufficient),
 *   - spawn a fresh detached `--isolated --port 0` dashboard and scrape its
 *     `HERMES_DASHBOARD_READY port=<n>` readiness line,
 *   - adopt the token the dashboard actually serves (served-token adoption),
 *   - clean up a stale dashboard only when it is provably ours.
 *
 * No `import 'electron'` so it's unit-testable with `node --test`. main.ts wires
 * the real SshConnection, fetch, adoptServedDashboardToken, and waitForHermes in.
 *
 * The minted HERMES_DASHBOARD_SESSION_TOKEN is the SPAWN credential. After
 * readiness the caller runs served-token adoption against the tunneled baseUrl
 * and the SERVED token's fingerprint is what lands in the lockfile — so the
 * reuse probe checks the credential that actually authenticates /api/ws, not
 * the minted one (which the dashboard may regen).
 */
declare const LOCKFILE_SCHEMA_VERSION = 2;
declare const PROTOCOL_VERSION = 1;
declare const READY_RE: RegExp;
declare const REMOTE_LOCK_DIR = "~/.hermes/desktop-ssh";
declare const SUPPORTED_REMOTE_OS: Set<string>;
declare const DEFAULT_READY_TIMEOUT_MS = 45000;
declare function classifySshReuseProof(proof: any, spawnNonce: any): "authenticated-ok" | "authenticated-stale";
declare function mintToken(): string;
declare function fingerprintToken(token: any): string;
declare function ownershipDirectory(ownershipId: any): string;
declare function lockfilePath(ownershipId: any): string;
declare function isLockfileSkew(lock: any): boolean;
declare function connectReservationPath(ownershipId: any): string;
declare function spawnLogPath(ownershipId: any, spawnNonce: any): string;
declare function spawnTokenPath(ownershipId: any, spawnNonce: any): string;
declare function shq(value: any): string;
declare function validateRemotePath(p: any): void;
declare function expandRemotePath(p: any): string;
declare function locateHermes(ssh: any, remoteHermesPath: any): Promise<string>;
declare function probeHermesVersion(ssh: any, hermesPath: any): Promise<any>;
declare function probeRemotePlatform(ssh: any): Promise<{
    os: any;
    arch: any;
}>;
declare function probeRemoteHermesHome(ssh: any): Promise<any>;
/**
 * Refuse normal SSH reuse/spawn while the remote install is being mutated.
 *
 * This probe intentionally uses only the host's system Python and raw marker
 * bytes; it never imports or executes code from the changing Hermes checkout.
 * Absence or a well-formed, confirmed-dead owner is clear. Every parse, read,
 * probe, or transport uncertainty fails closed so a Desktop relaunch cannot
 * start `serve` beside an updater that survived the old app process.
 */
declare function assertRemoteInstallUpdateClear(ssh: any, hermesHome: any): Promise<void>;
declare function listRemoteHermesProfiles(ssh: any): Promise<string[]>;
declare function readLockfile(ssh: any, ownershipId: any): Promise<any>;
declare function writeLockfile(ssh: any, ownershipId: any, lock: any): Promise<void>;
declare function removeLockfile(ssh: any, ownershipId: any): Promise<void>;
declare function remotePidAlive(ssh: any, pid: any): Promise<boolean>;
declare function remoteProcessCreationTime(ssh: any, pid: any): Promise<string>;
declare function pidIsOurDashboard(ssh: any, pid: any, spawnNonce: any, hermesPath?: string, hermesHome?: string, ownershipId?: string, profile?: string): Promise<boolean>;
declare function cleanupStale(ssh: any, ownershipId: any, lock: any, pidAlive?: boolean): Promise<void>;
declare function disconnect(ssh: any, ownershipId: any): Promise<void>;
/**
 * Stop one Desktop-owned POSIX serve before an install update.
 *
 * This is deliberately stricter than stale cleanup. The in-memory scope is a
 * snapshot of the ownership record that established the forward; immediately
 * before signalling we re-read that record, compare its PID + kernel creation
 * identity and random argv nonce, and prove the live argv is the exact
 * isolated serve Desktop launched. Any absence, parse failure, replacement,
 * or transport uncertainty refuses the kill. The lock is intentionally left
 * behind: the post-update reconnect reclaims the now-dead exact record, while
 * an old cleanup can never unlink a replacement owner.
 */
declare function terminateOwnedDashboardForUpdate(ssh: any, expected: any): Promise<{
    pid: any;
    terminated: boolean;
    alreadyStopped: boolean;
}>;
declare function buildSpawnCommand(hermesPath: any, profile: any, opts?: any): string;
declare function remoteSupportsSshOwnership(ssh: any, hermesPath: any): Promise<boolean>;
declare function scrapeReadyPort(ssh: any, logPath: any, { timeoutMs, isAlive, signal }?: any): Promise<number>;
declare function spawnRemoteDashboard(ssh: any, { hermesPath, profile, token, ownershipId, hermesHome, assertInstallClear }: {
    hermesPath: any;
    profile: any;
    token: any;
    ownershipId: any;
    hermesHome?: string;
    assertInstallClear?: () => Promise<void>;
}): Promise<{
    existing: boolean;
    pid?: undefined;
    spawnNonce?: undefined;
    logPath?: undefined;
    tokenFilePath?: undefined;
} | {
    pid: number;
    spawnNonce: string;
    logPath: string;
    tokenFilePath: string;
    existing?: undefined;
}>;
declare function isForwardBindCollision(error: any): boolean;
declare function openForward(deps: any, remotePort: any, attempts?: number): Promise<any>;
/**
 * Establish (or reuse) a remote dashboard and a tunnel to it. `deps` injects the
 * opened SshConnection, forward/pickLocalPort/waitForHermes, a token-gated
 * probeReuseProof, and adoptServedToken. Returns the connection descriptor
 * { baseUrl, token, tokenFingerprint, remotePort, localPort, pid, reused, platform }.
 */
declare function adoptOwnedServedToken(adoptServedToken: any, baseUrl: any, expectedToken: any, ssh: any, pid: any, label: any): Promise<any>;
declare function connect(deps: any): Promise<{
    baseUrl: string;
    token: any;
    tokenFingerprint: string;
    remotePort: any;
    localPort: any;
    pid: any;
    reused: boolean;
    platform: {
        os: any;
        arch: any;
    };
    hermesPath: string;
    hermesVersion: any;
    ownershipId: any;
    spawnNonce: any;
    logPath: any;
    hermesHome: any;
    startedAt: any;
    creationTime: any;
}>;
export { adoptOwnedServedToken, assertRemoteInstallUpdateClear, buildSpawnCommand, classifySshReuseProof, cleanupStale, connect, connectReservationPath, DEFAULT_READY_TIMEOUT_MS, disconnect, expandRemotePath, fingerprintToken, isForwardBindCollision, isLockfileSkew, listRemoteHermesProfiles, locateHermes, LOCKFILE_SCHEMA_VERSION, lockfilePath, mintToken, openForward, ownershipDirectory, pidIsOurDashboard, probeHermesVersion, probeRemoteHermesHome, probeRemotePlatform, PROTOCOL_VERSION, readLockfile, READY_RE, REMOTE_LOCK_DIR, remotePidAlive, remoteProcessCreationTime, remoteSupportsSshOwnership, removeLockfile, scrapeReadyPort, shq, spawnLogPath, spawnRemoteDashboard, spawnTokenPath, SUPPORTED_REMOTE_OS, terminateOwnedDashboardForUpdate, validateRemotePath, writeLockfile };
