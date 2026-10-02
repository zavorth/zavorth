import { exec, execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import process from 'node:process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../logger.js';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

const killswitchLogger = createLogger('killswitch');

/**
 * Default directory (inside the OS temp dir) that acts as the only automatically
 * trusted purge scratch root. Everything else must be registered explicitly.
 */
const DEFAULT_SCRATCH_ROOT_DIRNAME = 'zavorth-scratch';

/**
 * Environment variable allowing operators to configure an additional scratch root
 * whose contents may be automatically purged by the killswitch.
 */
const SCRATCH_ROOT_ENV_VAR = 'ZAVORTH_SCRATCH_ROOT';

/** TTL for cached ppid ancestry chains (kept short to bound pid-reuse staleness). */
const PPID_CHAIN_CACHE_TTL_MS = 30_000;

/**
 * TTL for the cached Windows parent map. Enumerating all parent relationships
 * via wmic/PowerShell is expensive (several seconds when wmic is absent), so
 * discovery and ancestry walks within a short window share one snapshot.
 */
const WINDOWS_PARENT_MAP_CACHE_TTL_MS = 10_000;

/** Hard cap for ppid chain walks; protects against cycles caused by pid reuse. */
const MAX_ANCESTRY_WALK_DEPTH = 32;

/**
 * Grace window during which a pid stays killable after explicit unregistration.
 * Legitimate callers (e.g. PtyTransportAdapter) unregister immediately before a
 * final tree-kill, so the pid must remain provably-owned for a short window.
 */
const UNREGISTERED_PID_GRACE_MS = 30_000;

/** Maximum number of retained audit records (ring buffer). */
const AUDIT_LOG_MAX_ENTRIES = 200;

/**
 * Audit event kinds emitted whenever the killswitch refuses a dangerous operation.
 */
export type KillswitchAuditEvent =
  | 'refused_protected_pid'
  | 'refused_ancestor_pid'
  | 'refused_untracked_pid'
  | 'refused_foreign_port_owner'
  | 'refused_purge_outside_scratch'
  | 'purge_failed'
  | 'port_scan_failed'
  | 'tree_discovery_failed';

/**
 * Immutable audit record for every refusal / skipped operation performed (or
 * refused) by the killswitch. Every record is also surfaced via the logger so
 * operators always see why an action was or was not taken.
 */
export interface KillswitchAuditRecord {
  readonly timestamp: number;
  readonly event: KillswitchAuditEvent;
  readonly reason: string;
  readonly pid?: number;
  readonly port?: number;
  readonly resourcePath?: string;
}

function isValidPid(pid: number): boolean {
  return typeof pid === 'number' && Number.isInteger(pid) && pid > 0;
}

function describeError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Detects the benign "tool executed but found nothing" exit (lsof / pgrep exit 1
 * with no output) so it is not treated as a failure worth warning about.
 * Child-process failures carry a numeric exit code in `code` plus captured
 * stdout/stderr buffers.
 */
function isNoMatchExit(err: unknown): boolean {
  const e = err as { code?: string | number; stdout?: string | Buffer; stderr?: string | Buffer };
  return e.code === 1 && !String(e.stderr ?? '').trim() && !String(e.stdout ?? '').trim();
}

let ancestryProbeUnavailableWarned = false;

function warnAncestryProbeUnavailableOnce(tool: string): void {
  if (ancestryProbeUnavailableWarned) {
    return;
  }
  ancestryProbeUnavailableWarned = true;
  killswitchLogger.warn(
    `[Killswitch] Process ancestry probing is unavailable (${tool} not found); ` +
      'ancestry guard is limited to self + direct parent for this run.',
  );
}

/** Detects "command not recognized/found" style failures in child-process errors. */
function isToolMissingError(err: unknown): boolean {
  const e = err as { stderr?: string | Buffer; code?: unknown };
  const stderrText = String(e?.stderr ?? '');
  return /not recognized|not found|no such file/i.test(stderrText) || e?.code === 'ENOENT';
}

/** Cached ppid chain: pid -> ancestor chain (parent first) with expiry. */
interface PpidChainCacheEntry {
  readonly chain: readonly number[];
  readonly expiresAt: number;
}

/**
 * Module-level cache so every ZavorthProcessKillswitch instance (and the
 * singleton) shares ancestry lookups within the TTL window.
 */
const ppidChainCache = new Map<number, PpidChainCacheEntry>();

/**
 * A single LISTENING row parsed from Windows `netstat -ano -p tcp` output.
 */
export interface NetstatListeningRow {
  readonly pid: number;
  readonly port: number;
}

/**
 * Parses Windows netstat output into LISTENING rows. Only exact local-port
 * matches must be used for ownership decisions: the historical substring
 * match (`:80`) also matched unrelated listeners on :8080.
 */
function parseNetstatListeningRows(stdout: string): NetstatListeningRow[] {
  const rows: NetstatListeningRow[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    // TCP lines: <proto> <local> <foreign> <state> <pid>
    const parts = rawLine.trim().split(/\s+/);
    if (parts.length < 5 || parts[0] !== 'TCP' || parts[3] !== 'LISTENING') {
      continue;
    }
    const localAddress = parts[1] ?? '';
    const portSegment = localAddress.substring(localAddress.lastIndexOf(':') + 1);
    const pid = parseInt(parts[4] ?? '', 10);
    const port = parseInt(portSegment, 10);
    if (isValidPid(pid) && !isNaN(port) && port > 0 && port <= 65535) {
      rows.push({ pid, port });
    }
  }
  return rows;
}

function parseNetstatListeningPids(stdout: string, port: number): number[] {
  return parseNetstatListeningRows(stdout)
    .filter((row) => row.port === port)
    .map((row) => row.pid);
}

/**
 * Parses `lsof -t` output (one pid per line) into a list of pids.
 */
function parseLsofListeningPids(stdout: string): number[] {
  return stdout
    .trim()
    .split(/\s+/)
    .map((entry) => parseInt(entry, 10))
    .filter((pid) => isValidPid(pid));
}

/**
 * Queries the parent pid of a POSIX process via `ps -o ppid= -p <pid>`
 * (Linux/macOS/WSL). The direct parent of the current process is always known
 * via `process.ppid`. Returns null when the parent cannot be determined
 * (dead pid, or `ps` is unavailable). Windows ancestry uses the shared parent
 * map snapshot instead (see fetchWindowsParentMapAsync).
 */
async function queryUnixParentPidAsync(pid: number): Promise<number | null> {
  if (pid === process.pid) {
    return process.ppid > 0 ? process.ppid : null;
  }
  try {
    const { stdout } = await execFileAsync('ps', ['-o', 'ppid=', '-p', String(pid)]);
    const parent = parseInt(stdout.trim(), 10);
    if (isValidPid(parent)) {
      return parent;
    }
  } catch (err) {
    if (isToolMissingError(err)) {
      warnAncestryProbeUnavailableOnce('ps');
    }
  }
  return null;
}

/**
 * Parses wmic CSV output (`Node,ParentProcessId,ProcessId`) into a child->parent map.
 */
function parseWmicCsvParentMap(stdout: string): Map<number, number> {
  const map = new Map<number, number>();
  for (const line of stdout.split(/\r?\n/)) {
    const parts = line.split(',');
    if (parts.length >= 3) {
      const parent = parseInt(parts[1]?.trim() ?? '', 10);
      const child = parseInt(parts[2]?.trim() ?? '', 10);
      if (isValidPid(parent) && isValidPid(child)) {
        map.set(child, parent);
      }
    }
  }
  return map;
}

/**
 * Parses PowerShell CSV output (`ProcessId,ParentProcessId`) into a child->parent map.
 */
function parsePowerShellCsvParentMap(stdout: string): Map<number, number> {
  const map = new Map<number, number>();
  for (const line of stdout.split(/\r?\n/)) {
    const cleaned = line.replace(/"/g, '');
    const [childStr, parentStr] = cleaned.split(',');
    const child = parseInt(childStr?.trim() ?? '', 10);
    const parent = parseInt(parentStr?.trim() ?? '', 10);
    if (isValidPid(parent) && isValidPid(child)) {
      map.set(child, parent);
    }
  }
  return map;
}

/**
 * One-shot snapshot of the Windows process parent map (child pid -> parent pid).
 * Tries `wmic` first and falls back to PowerShell Get-CimInstance - wmic is
 * removed on recent Windows builds and absent under Wine, so neither tool may
 * be assumed present. Results are cached briefly (WINDOWS_PARENT_MAP_CACHE_TTL_MS)
 * so tree discovery and ancestry walks within the same kill operation share a
 * single OS enumeration. Returns null when the map cannot be obtained.
 */
let windowsParentMapCache: { map: Map<number, number>; expiresAt: number } | null = null;

function readCachedWindowsParentMap(): Map<number, number> | null {
  if (windowsParentMapCache && windowsParentMapCache.expiresAt > Date.now()) {
    return windowsParentMapCache.map;
  }
  windowsParentMapCache = null;
  return null;
}

function storeCachedWindowsParentMap(map: Map<number, number>): void {
  windowsParentMapCache = { map, expiresAt: Date.now() + WINDOWS_PARENT_MAP_CACHE_TTL_MS };
}

async function fetchWindowsParentMapAsync(): Promise<Map<number, number> | null> {
  const cached = readCachedWindowsParentMap();
  if (cached) {
    return cached;
  }
  try {
    const { stdout } = await execAsync('wmic process get ProcessId,ParentProcessId /format:csv', {
      windowsHide: true,
    });
    const map = parseWmicCsvParentMap(stdout);
    if (map.size > 0) {
      storeCachedWindowsParentMap(map);
      return map;
    }
  } catch {
    // wmic unavailable (removed on recent Windows, absent under Wine); fall through.
  }
  try {
    const { stdout } = await execAsync(
      'powershell -NoProfile -Command "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId | ConvertTo-Csv -NoTypeInformation"',
      { windowsHide: true },
    );
    const map = parsePowerShellCsvParentMap(stdout);
    if (map.size > 0) {
      storeCachedWindowsParentMap(map);
      return map;
    }
  } catch (err) {
    if (isToolMissingError(err)) {
      warnAncestryProbeUnavailableOnce('wmic and powershell');
    }
  }
  return null;
}

/** Synchronous mirror of fetchWindowsParentMapAsync for exit-handler paths. */
function fetchWindowsParentMapSync(): Map<number, number> | null {
  const cached = readCachedWindowsParentMap();
  if (cached) {
    return cached;
  }
  const syncOpts = { windowsHide: true, stdio: 'pipe' } as const;
  try {
    const stdout = execSync('wmic process get ProcessId,ParentProcessId /format:csv', {
      ...syncOpts,
      encoding: 'utf8',
    });
    const map = parseWmicCsvParentMap(String(stdout));
    if (map.size > 0) {
      storeCachedWindowsParentMap(map);
      return map;
    }
  } catch {
    // wmic unavailable; fall through to PowerShell.
  }
  try {
    const stdout = execSync(
      'powershell -NoProfile -Command "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId | ConvertTo-Csv -NoTypeInformation"',
      { ...syncOpts, encoding: 'utf8' },
    );
    const map = parsePowerShellCsvParentMap(String(stdout));
    if (map.size > 0) {
      storeCachedWindowsParentMap(map);
      return map;
    }
  } catch (err) {
    if (isToolMissingError(err)) {
      warnAncestryProbeUnavailableOnce('wmic and powershell (sync)');
    }
  }
  return null;
}

/** Synchronous POSIX mirror of queryUnixParentPidAsync for exit-handler code paths. */
function queryUnixParentPidSync(pid: number): number | null {
  if (pid === process.pid) {
    return process.ppid > 0 ? process.ppid : null;
  }
  const syncOpts = { windowsHide: true, stdio: 'pipe' } as const;
  try {
    const stdout = execSync(`ps -o ppid= -p ${pid}`, { ...syncOpts, encoding: 'utf8' });
    const parent = parseInt(String(stdout).trim(), 10);
    if (isValidPid(parent)) {
      return parent;
    }
  } catch (err) {
    if (isToolMissingError(err)) {
      warnAncestryProbeUnavailableOnce('ps (sync)');
    }
  }
  return null;
}

/**
 * Strategy used when terminating a process or process tree.
 */
export type KillStrategy = 'graceful' | 'forceful' | 'emergency_stop';

/**
 * Detailed tracked process metadata.
 */
export interface TrackedProcessInfo {
  readonly pid: number;
  readonly parentPid?: number;
  readonly command: string;
  readonly startedAt: number;
  readonly treePids: number[];
  readonly status: 'RUNNING' | 'TERMINATED' | 'ORPHANED';
}

/**
 * Options for terminating a process tree.
 */
export interface KillProcessOptions {
  readonly gracefulTimeoutMs?: number;
  readonly strategy?: KillStrategy;
  readonly sanitizeResources?: boolean;
}

/**
 * Result receipt of a process tree kill operation.
 */
export interface ProcessKillResult {
  readonly targetPid: number;
  readonly killedPids: number[];
  readonly failedPids: number[];
  readonly success: boolean;
  readonly strategyUsed: KillStrategy;
  readonly durationMs: number;
  readonly releasedPorts?: number[];
  readonly purgedResources?: string[];
  readonly errors?: string[];
}

/**
 * Core interface contract for OS-level process management and termination.
 */
export interface IProcessKillswitch {
  registerProcess(pid: number, command?: string, parentPid?: number): void;
  unregisterProcess(pid: number): void;
  registerAssociatedResource(pid: number, resourcePath: string): void;
  registerAssociatedPort(pid: number, port: number): void;
  discoverProcessTree(rootPid: number): Promise<number[]>;
  discoverListeningPorts(pid: number): Promise<number[]>;
  verifyOwnedPid(rootPid: number, candidatePid: number): Promise<boolean>;
  walkPpidChain(pid: number): Promise<number[]>;
  isOurAncestor(pid: number): Promise<boolean>;
  purgeAssociatedResources(pid: number): Promise<{ purged: string[]; failed: string[] }>;
  reapListeningPorts(pid: number): Promise<{ releasedPorts: number[]; freedPids: number[] }>;
  terminateProcessTree(
    rootPid: number,
    options?: KillProcessOptions,
  ): Promise<{
    killedPids: number[];
    success: boolean;
    releasedPorts?: number[];
    purgedResources?: string[];
  }>;
  emergencyStopAll(): Promise<{ totalTerminated: number; errors: string[] }>;
  getTrackedProcesses(): TrackedProcessInfo[];
}

/**
 * Invariant protected processes that must NEVER be terminated by the killswitch.
 */
const PROTECTED_SYSTEM_NAMES = new Set([
  'system',
  'system idle process',
  'svchost.exe',
  'explorer.exe',
  'csrss.exe',
  'lsass.exe',
  'services.exe',
  'smss.exe',
  'wininit.exe',
  'init',
  'systemd',
  'launchd',
]);

/**
 * ZavorthProcessKillswitch provides cross-platform OS-level process tree discovery,
 * active PID tracking, graceful SIGTERM -> SIGKILL escalation, and global emergency stop.
 *
 * Safety invariants enforced on EVERY termination path:
 * - Protected PIDs (self, direct parent, low system pids) are never signalled.
 * - Ancestor guard: any PID on the ppid chain of the current process is refused,
 *   because `taskkill /T` / `process.kill(-pgid)` would walk the whole tree and
 *   take down the orchestrator with it.
 * - Ownership guard: only PIDs registered with the killswitch (or members of a
 *   tracked process tree, or explicitly unregistered within a short grace
 *   window) may be terminated. Subagent-supplied PIDs are never trusted.
 * - Port reaper: a registered port is only reaped from a PID provably inside
 *   the tracked process tree; foreign port owners are never killed.
 * - Purge allowlist: only paths strictly inside a configured scratch root
 *   (default `<tmpdir>/zavorth-scratch`, plus registered/env-configured roots)
 *   may be deleted. Every other path is refused with a warning and audit entry.
 */
export class ZavorthProcessKillswitch implements IProcessKillswitch {
  private static instance: ZavorthProcessKillswitch | null = null;
  private readonly trackedProcesses = new Map<number, {
    pid: number;
    parentPid?: number;
    command: string;
    startedAt: number;
    knownTreePids: Set<number>;
    status: 'RUNNING' | 'TERMINATED' | 'ORPHANED';
  }>();
  private readonly associatedResources = new Map<number, Set<string>>();
  private readonly associatedPorts = new Map<number, Set<number>>();

  /** Explicitly registered purge scratch roots (allowlist). */
  private readonly registeredScratchRoots = new Set<string>();

  /** Ring buffer of security-relevant refusals and failures. */
  private readonly auditLog: KillswitchAuditRecord[] = [];

  /** Pids that stayed killable for a grace window after unregistration. */
  private readonly unregisteredPids = new Map<number, number>();

  /** TEST_ONLY: when true, kill attempts are simulated instead of executed. */
  private dryRunKill = false;

  private exitHooksInstalled = false;
  private readonly exitBoundHandler: () => void;

  constructor() {
    this.exitBoundHandler = () => {
      // Synchronous emergency cleanup during process exit if needed
      this.emergencyStopAllSync();
    };
  }

  /**
   * Retrieves the global singleton instance.
   */
  public static getInstance(): ZavorthProcessKillswitch {
    if (!ZavorthProcessKillswitch.instance) {
      ZavorthProcessKillswitch.instance = new ZavorthProcessKillswitch();
    }
    return ZavorthProcessKillswitch.instance;
  }

  /**
   * Registers an associated file or directory resource (e.g. temporary workspace or scratch path) for a PID.
   */
  public registerAssociatedResource(pid: number, resourcePath: string): void {
    if (typeof pid !== 'number' || pid <= 0 || !resourcePath || typeof resourcePath !== 'string') {
      return;
    }
    const set = this.associatedResources.get(pid) ?? new Set<string>();
    set.add(path.resolve(resourcePath));
    this.associatedResources.set(pid, set);
  }

  /**
   * Retrieves registered associated file or directory resources for a PID.
   */
  public getAssociatedResources(pid: number): string[] {
    return Array.from(this.associatedResources.get(pid) ?? []);
  }

  /**
   * Registers a dedicated TCP port known to be allocated to a process.
   */
  public registerAssociatedPort(pid: number, port: number): void {
    if (typeof pid !== 'number' || pid <= 0 || typeof port !== 'number' || port <= 0 || port > 65535) {
      return;
    }
    const set = this.associatedPorts.get(pid) ?? new Set<number>();
    set.add(port);
    this.associatedPorts.set(pid, set);
  }

  /**
   * Retrieves registered associated TCP ports for a PID.
   */
  public getAssociatedPorts(pid: number): number[] {
    return Array.from(this.associatedPorts.get(pid) ?? []);
  }

  /**
   * Registers a spawned process PID in the active supervision registry.
   */
  public registerProcess(pid: number, command = 'unknown', parentPid?: number): void {
    if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) {
      throw new Error(`Invalid PID for registration: ${pid}`);
    }

    if (this.isProtectedPid(pid)) {
      throw new Error(`Refusing to register protected process PID: ${pid}`);
    }

    this.trackedProcesses.set(pid, {
      pid,
      parentPid,
      command,
      startedAt: Date.now(),
      knownTreePids: new Set([pid]),
      status: 'RUNNING',
    });
  }

  /**
   * Unregisters a completed or cleaned-up process from active tracking.
   *
   * The pid stays "provably owned" for a short grace window afterwards so that
   * legitimate cleanup sequences which unregister right before a final tree
   * kill (e.g. PtyTransportAdapter) are not refused by the ownership guard.
   */
  public unregisterProcess(pid: number): void {
    if (this.trackedProcesses.delete(pid)) {
      this.unregisteredPids.set(pid, Date.now() + UNREGISTERED_PID_GRACE_MS);
    }
  }

  /**
   * Returns a snapshot of all currently tracked processes with updated liveness statuses.
   */
  public getTrackedProcesses(): TrackedProcessInfo[] {
    const results: TrackedProcessInfo[] = [];

    for (const [pid, info] of this.trackedProcesses.entries()) {
      const isAlive = this.isProcessAlive(pid);
      const currentStatus: 'RUNNING' | 'TERMINATED' | 'ORPHANED' = info.status === 'TERMINATED'
        ? 'TERMINATED'
        : isAlive ? 'RUNNING' : 'TERMINATED';

      results.push({
        pid: info.pid,
        parentPid: info.parentPid,
        command: info.command,
        startedAt: info.startedAt,
        treePids: Array.from(info.knownTreePids),
        status: currentStatus,
      });
    }

    return results;
  }

  /**
   * Discovers all descendant child PIDs belonging to a given root PID.
   * Returns a flattened array of PIDs ordered with children before parents.
   */
  public async discoverProcessTree(rootPid: number): Promise<number[]> {
    if (typeof rootPid !== 'number' || !Number.isInteger(rootPid) || rootPid <= 0) {
      return [];
    }

    if (!this.isProcessAlive(rootPid)) {
      return [];
    }

    const descendants: number[] = [];
    const isWindows = process.platform === 'win32';

    try {
      if (isWindows) {
        const tree = await this.discoverWindowsProcessTree(rootPid);
        descendants.push(...tree);
      } else {
        const tree = await this.discoverUnixProcessTree(rootPid);
        descendants.push(...tree);
      }
    } catch (err) {
      killswitchLogger.warn(
        `[Killswitch] Process tree discovery failed for PID ${rootPid}: ${describeError(err)}; falling back to root-only discovery.`,
      );
      this.audit({
        event: 'tree_discovery_failed',
        reason: `Tree discovery failed: ${describeError(err)}`,
        pid: rootPid,
      });
      // Fallback: If OS query fails, ensure root PID is at least discovered if alive
      if (this.isProcessAlive(rootPid) && !descendants.includes(rootPid)) {
        descendants.push(rootPid);
      }
    }

    // Ensure rootPid is in the tree list if alive
    if (this.isProcessAlive(rootPid) && !descendants.includes(rootPid)) {
      descendants.push(rootPid);
    }

    // Update tracked registry if rootPid is tracked
    const tracked = this.trackedProcesses.get(rootPid);
    if (tracked) {
      for (const p of descendants) {
        tracked.knownTreePids.add(p);
      }
    }

    return descendants;
  }

  /**
   * Terminates a root process and its entire process tree, using graceful escalation.
   *
   * Defense in depth (applies to every caller, including supervisors fed by
   * subagent-supplied PIDs):
   * 1. protected PIDs are refused outright (throws);
   * 2. ancestors of the current process are refused outright (throws) - a tree
   *    kill of an ancestor would terminate the orchestrator itself;
   * 3. untracked, provably-not-owned PIDs are refused with a warning when alive
   *    (dead PIDs remain a successful no-op);
   * 4. each signalled tree member is re-checked against the protected and
   *    cached-ancestor sets.
   */
  public async terminateProcessTree(
    rootPid: number,
    options: KillProcessOptions = {},
  ): Promise<{
    killedPids: number[];
    success: boolean;
    releasedPorts?: number[];
    purgedResources?: string[];
  }> {
    if (typeof rootPid !== 'number' || !Number.isInteger(rootPid) || rootPid <= 0) {
      return { killedPids: [], success: false };
    }

    if (this.isProtectedPid(rootPid)) {
      this.audit({
        event: 'refused_protected_pid',
        reason: `Refusing to terminate protected PID ${rootPid}`,
        pid: rootPid,
      });
      throw new Error(`Security invariant violation: Cannot terminate protected PID ${rootPid}.`);
    }

    // Ancestry guard: refusing here is loud (error + audit), never a silent skip.
    if (await this.isOurAncestor(rootPid)) {
      const reason =
        `Security invariant violation: PID ${rootPid} is an ancestor of the current process; ` +
        'refusing tree termination.';
      killswitchLogger.error(`[Killswitch] ${reason}`);
      this.audit({ event: 'refused_ancestor_pid', reason, pid: rootPid });
      throw new Error(reason);
    }

    // Ownership guard: the pid must be a tracked root, a member of a tracked
    // tree, or recently unregistered. Otherwise it is not provably ours.
    const ownedAsTrackedRoot = await this.verifyOwnedPid(rootPid, rootPid);
    if (!ownedAsTrackedRoot && !this.isKnownOwnedPid(rootPid)) {
      if (!this.isProcessAlive(rootPid)) {
        // Nothing to kill; preserve the historical no-op success contract.
        this.markTrackedAsTerminated(rootPid);
        return { killedPids: [], success: true };
      }
      const reason =
        `PID ${rootPid} is not registered with the killswitch nor part of a tracked ` +
        'process tree; refusing termination to avoid killing a foreign process.';
      killswitchLogger.warn(`[Killswitch] ${reason}`);
      this.audit({ event: 'refused_untracked_pid', reason, pid: rootPid });
      return { killedPids: [], success: false };
    }

    // Discover active listening ports before stopping the process tree
    if (options.sanitizeResources !== false) {
      try {
        await this.discoverListeningPorts(rootPid);
      } catch (err) {
        killswitchLogger.warn(
          `[Killswitch] Listening port discovery failed for PID ${rootPid}: ${describeError(err)}; continuing with termination.`,
        );
      }
    }

    // Publish the logical terminal state before asynchronous discovery or OS
    // commands. Windows may keep a PID observable while taskkill completes.
    this.markTrackedAsTerminated(rootPid);

    const gracefulTimeoutMs = options.gracefulTimeoutMs ?? 2000;
    const isWindows = process.platform === 'win32';

    // 1. Discover all tree PIDs before starting termination
    const initialTreePids = await this.discoverProcessTree(rootPid);
    if (!initialTreePids.includes(rootPid) && this.isProcessAlive(rootPid)) {
      initialTreePids.push(rootPid);
    }

    if (initialTreePids.length === 0 && !this.isProcessAlive(rootPid)) {
      this.markTrackedAsTerminated(rootPid);
      return { killedPids: [], success: true };
    }

    // TEST_ONLY dry-run: all guards above have run; simulate the kill below.
    if (this.dryRunKill) {
      const wouldKill = initialTreePids.filter((pid) => this.isProcessAlive(pid));
      killswitchLogger.info(
        `[Killswitch] Dry-run termination for root PID ${rootPid}: would kill [${wouldKill.join(', ')}].`,
      );
      return { killedPids: wouldKill, success: wouldKill.length > 0 || !this.isProcessAlive(rootPid) };
    }

    const killedPids: number[] = [];

    // 2. Graceful termination attempt (if gracefulTimeoutMs > 0)
    if (gracefulTimeoutMs > 0) {
      if (isWindows) {
        // Attempt soft taskkill without /F or SIGINT
        try {
          await execAsync(`taskkill /PID ${rootPid} /T`);
        } catch (err) {
          killswitchLogger.warn(
            `[Killswitch] Graceful taskkill failed for PID ${rootPid}: ${describeError(err)}; falling back to signals.`,
          );
          // Fall back to Node SIGINT/SIGTERM
          for (const pid of initialTreePids) {
            this.safeSendSignal(pid, 'SIGINT');
          }
        }
      } else {
        // Send SIGTERM to descendants in reverse order
        for (const pid of initialTreePids) {
          this.safeSendSignal(pid, 'SIGTERM');
        }
      }

      // Wait for processes to exit up to gracefulTimeoutMs
      const deadline = Date.now() + gracefulTimeoutMs;
      while (Date.now() < deadline) {
        const stillAlive = initialTreePids.filter((pid) => this.isProcessAlive(pid));
        if (stillAlive.length === 0) {
          break;
        }
        await this.delay(50);
      }
    }

    // 3. Forceful termination (SIGKILL / taskkill /F /T) for any remaining processes
    const remainingPids = initialTreePids.filter((pid) => this.isProcessAlive(pid));

    if (remainingPids.length > 0 || !isWindows) {
      if (isWindows) {
        try {
          await execAsync(`taskkill /PID ${rootPid} /T /F`);
        } catch (err) {
          killswitchLogger.warn(
            `[Killswitch] Forceful taskkill /T failed for PID ${rootPid}: ${describeError(err)}; falling back to per-PID kills.`,
          );
          // Fall back to individual forceful kill
          for (const pid of remainingPids) {
            if (this.isCachedOurAncestor(pid)) {
              const reason = `PID ${pid} resolved to an ancestor of the current process during escalation; skipping kill.`;
              killswitchLogger.error(`[Killswitch] ${reason}`);
              this.audit({ event: 'refused_ancestor_pid', reason, pid });
              continue;
            }
            try {
              await execAsync(`taskkill /PID ${pid} /F`);
            } catch (taskkillErr) {
              killswitchLogger.warn(
                `[Killswitch] Per-PID taskkill failed for PID ${pid}: ${describeError(taskkillErr)}; escalating to SIGKILL.`,
              );
              this.safeSendSignal(pid, 'SIGKILL');
            }
          }
        }
      } else {
        for (const pid of remainingPids) {
          this.safeSendSignal(pid, 'SIGKILL');
        }
      }
    }

    // 4. Verify terminated PIDs
    await this.delay(50);
    for (const pid of initialTreePids) {
      if (!this.isProcessAlive(pid)) {
        killedPids.push(pid);
      }
    }

    this.markTrackedAsTerminated(rootPid);

    let releasedPorts: number[] | undefined;
    let purgedResources: string[] | undefined;

    if (options.sanitizeResources !== false) {
      try {
        const portResult = await this.reapListeningPorts(rootPid);
        releasedPorts = portResult.releasedPorts;
      } catch (err) {
        killswitchLogger.warn(
          `[Killswitch] Port reaping failed for PID ${rootPid}: ${describeError(err)}; ports may linger.`,
        );
      }
      try {
        const resourceResult = await this.purgeAssociatedResources(rootPid);
        purgedResources = resourceResult.purged;
      } catch (err) {
        killswitchLogger.warn(
          `[Killswitch] Resource purge failed for PID ${rootPid}: ${describeError(err)}; resources may linger.`,
        );
      }
    }

    const isRootDead = !this.isProcessAlive(rootPid);
    return {
      killedPids,
      success: isRootDead,
      ...(releasedPorts ? { releasedPorts } : {}),
      ...(purgedResources ? { purgedResources } : {}),
    };
  }

  /**
   * Global Emergency Stop (E-Stop): forcibly terminates all tracked process trees immediately.
   */
  public async emergencyStopAll(): Promise<{ totalTerminated: number; errors: string[] }> {
    const errors: string[] = [];
    let totalTerminated = 0;

    const trackedList = Array.from(this.trackedProcesses.keys());

    for (const rootPid of trackedList) {
      try {
        if (this.isProcessAlive(rootPid)) {
          const result = await this.terminateProcessTree(rootPid, { gracefulTimeoutMs: 0 });
          totalTerminated += result.killedPids.length;
        }
        this.trackedProcesses.delete(rootPid);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`Failed to emergency stop PID ${rootPid}: ${msg}`);
      }
    }

    return {
      totalTerminated,
      errors,
    };
  }

  /**
   * Synchronous emergency stop used during process exit handlers.
   */
  public emergencyStopAllSync(): void {
    const isWindows = process.platform === 'win32';

    // Prewarm the shared ancestry cache so the guard below is effective in the
    // synchronous exit path as well (skipped when there is nothing to kill).
    if (this.trackedProcesses.size > 0) {
      this.walkPpidChainSync(process.pid);
    }

    for (const rootPid of this.trackedProcesses.keys()) {
      if (this.isProtectedPid(rootPid)) {
        killswitchLogger.warn(`[Killswitch] Emergency stop skipped protected PID ${rootPid}.`);
        this.audit({
          event: 'refused_protected_pid',
          reason: 'Emergency stop skipped protected PID',
          pid: rootPid,
        });
        continue;
      }

      if (this.isCachedOurAncestor(rootPid)) {
        killswitchLogger.error(
          `[Killswitch] Emergency stop refused for PID ${rootPid}: it is an ancestor of the current process.`,
        );
        this.audit({
          event: 'refused_ancestor_pid',
          reason: 'Emergency stop refused for ancestor PID',
          pid: rootPid,
        });
        continue;
      }

      try {
        if (isWindows) {
          execSync(`taskkill /PID ${rootPid} /T /F`, {
            stdio: 'ignore',
            windowsHide: true,
          });
        } else {
          process.kill(rootPid, 'SIGKILL');
        }
      } catch (err) {
        killswitchLogger.warn(
          `[Killswitch] Emergency stop kill failed for PID ${rootPid}: ${describeError(err)}; process may have already exited.`,
        );
      }
    }
    this.trackedProcesses.clear();
  }

  /**
   * Verifies whether a given PID is currently active in the OS.
   */
  public isProcessAlive(pid: number): boolean {
    if (typeof pid !== 'number' || pid <= 0) {
      return false;
    }

    try {
      // Sending signal 0 does not kill the process, but checks if it exists
      process.kill(pid, 0);
      return true;
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException).code;
      // EPERM means process exists but we lack permission to signal it
      return code === 'EPERM';
    }
  }

  /**
   * Checks whether a PID or process name is protected from termination.
   */
  public isProtectedPid(pid: number): boolean {
    if (pid <= 4) {
      return true;
    }
    if (pid === process.pid) {
      return true;
    }
    if (pid === process.ppid) {
      return true;
    }
    return false;
  }

  /**
   * Checks whether a process name matches a protected system process.
   */
  public static isProtectedProcess(nameOrPid: string | number): boolean {
    if (typeof nameOrPid === 'number') {
      return nameOrPid <= 4 || nameOrPid === process.pid || nameOrPid === process.ppid;
    }

    const normalized = nameOrPid.trim().toLowerCase();
    return PROTECTED_SYSTEM_NAMES.has(normalized);
  }

  /**
   * Installs process lifecycle exit hooks to prevent orphaned child processes.
   */
  public installExitHooks(): void {
    if (this.exitHooksInstalled) {
      return;
    }

    process.once('SIGINT', this.exitBoundHandler);
    process.once('SIGTERM', this.exitBoundHandler);
    process.once('exit', this.exitBoundHandler);
    this.exitHooksInstalled = true;
  }

  /**
   * Uninstalls process lifecycle exit hooks.
   */
  public uninstallExitHooks(): void {
    if (!this.exitHooksInstalled) {
      return;
    }

    process.removeListener('SIGINT', this.exitBoundHandler);
    process.removeListener('SIGTERM', this.exitBoundHandler);
    process.removeListener('exit', this.exitBoundHandler);
    this.exitHooksInstalled = false;
  }

  /**
   * Purges all registered associated temporary files and directories for a terminated process.
   *
   * Every candidate path must pass the scratch-root allowlist (isSafeToPurgePath);
   * denials and failures are logged and audited, never silently skipped.
   */
  public async purgeAssociatedResources(pid: number): Promise<{ purged: string[]; failed: string[] }> {
    const resources = this.associatedResources.get(pid);
    if (!resources || resources.size === 0) {
      return { purged: [], failed: [] };
    }

    const purged: string[] = [];
    const failed: string[] = [];

    for (const resourcePath of Array.from(resources)) {
      if (!this.isSafeToPurgePath(resourcePath)) {
        killswitchLogger.warn(
          `[Killswitch] Purge denied for ${resourcePath}: path resolves outside the configured scratch roots; skipping automatic deletion.`,
        );
        this.audit({
          event: 'refused_purge_outside_scratch',
          reason: `Path ${resourcePath} is outside every configured scratch root`,
          pid,
          resourcePath,
        });
        failed.push(resourcePath);
        continue;
      }
      try {
        await fs.promises.rm(resourcePath, { recursive: true, force: true });
        purged.push(resourcePath);
      } catch (err) {
        killswitchLogger.warn(
          `[Killswitch] Purge failed for ${resourcePath}: ${describeError(err)}; leaving the resource in place.`,
        );
        this.audit({
          event: 'purge_failed',
          reason: `Purge failed: ${describeError(err)}`,
          pid,
          resourcePath,
        });
        failed.push(resourcePath);
      }
    }

    this.associatedResources.delete(pid);
    return { purged, failed };
  }

  /**
   * Discovers active listening TCP ports bound to a specific process PID.
   */
  public async discoverListeningPorts(pid: number): Promise<number[]> {
    if (typeof pid !== 'number' || pid <= 0) {
      return [];
    }

    const discoveredPorts: number[] = [];
    const isWindows = process.platform === 'win32';

    try {
      if (isWindows) {
        const { stdout } = await execAsync('netstat -ano -p tcp', { windowsHide: true });
        for (const row of parseNetstatListeningRows(stdout)) {
          if (row.pid === pid && !discoveredPorts.includes(row.port)) {
            discoveredPorts.push(row.port);
          }
        }
      } else {
        const { stdout } = await execAsync(`lsof -nP -iTCP -sTCP:LISTEN -p ${pid}`);
        const lines = stdout.split(/\r?\n/);
        for (const line of lines) {
          const match = line.match(/:(\d+)\s+\(LISTEN\)/);
          if (match && match[1]) {
            const port = parseInt(match[1], 10);
            if (!isNaN(port) && port > 0 && !discoveredPorts.includes(port)) {
              discoveredPorts.push(port);
            }
          }
        }
      }
    } catch (err) {
      if (!isNoMatchExit(err)) {
        killswitchLogger.warn(
          `[Killswitch] Listening port discovery failed for PID ${pid}: ${describeError(err)}; keeping existing registrations only.`,
        );
      }
    }

    if (discoveredPorts.length > 0) {
      const existing = this.associatedPorts.get(pid) ?? new Set<number>();
      for (const p of discoveredPorts) {
        existing.add(p);
      }
      this.associatedPorts.set(pid, existing);
    }

    return discoveredPorts;
  }

  /**
   * Reaps lingering orphan processes holding onto the process's allocated ports.
   *
   * SAFETY (C1): the raw port scan (netstat/lsof) is only used to FIND the
   * current port owner; the decision to kill ("safeToProceed") is derived
   * exclusively from the tracked process set:
   * - the owner must be inside `ownedPids` (the tracked root, its known tree
   *   pids, and its freshly discovered descendants), and
   * - the owner must pass `verifyOwnedPid` (or be provably known-owned).
   * Any other owner is a foreign process (a port we never truly owned, or one
   * reclaimed by someone else) and is NEVER terminated - a warning + audit
   * record is emitted instead. On POSIX the scan itself is restricted to
   * LISTEN-state sockets (`lsof -sTCP:LISTEN`), so ESTABLISHED client sockets
   * of unrelated processes are not even considered candidates.
   */
  public async reapListeningPorts(pid: number): Promise<{ releasedPorts: number[]; freedPids: number[] }> {
    const ports = this.associatedPorts.get(pid);
    if (!ports || ports.size === 0) {
      return { releasedPorts: [], freedPids: [] };
    }

    // Safe-to-proceed set: PIDs provably owned by the tracked root.
    const ownedPids = new Set<number>([pid]);
    const tracked = this.trackedProcesses.get(pid);
    if (tracked) {
      for (const treePid of tracked.knownTreePids) {
        ownedPids.add(treePid);
      }
      try {
        for (const discovered of await this.discoverProcessTree(pid)) {
          ownedPids.add(discovered);
        }
      } catch (err) {
        killswitchLogger.warn(
          `[Killswitch] Tree discovery failed for PID ${pid} while reaping ports: ${describeError(err)}; using previously known tree PIDs only.`,
        );
      }
    } else if (!this.isKnownOwnedPid(pid)) {
      killswitchLogger.warn(
        `[Killswitch] Refusing to reap ports for PID ${pid}: PID is not part of the tracked process set; skipping ${ports.size} registered port(s).`,
      );
      this.audit({
        event: 'refused_untracked_pid',
        reason: `Port reap refused: PID ${pid} is not in the tracked process set`,
        pid,
      });
      this.associatedPorts.delete(pid);
      return { releasedPorts: [], freedPids: [] };
    }

    const releasedPorts: number[] = [];
    const freedPids: number[] = [];

    for (const port of Array.from(ports)) {
      try {
        const ownerPids = await this.scanListeningPortOwners(port);
        let freedAnyOwner = false;

        for (const ownerPid of ownerPids) {
          if (this.isProtectedPid(ownerPid)) {
            killswitchLogger.warn(
              `[Killswitch] Port ${port} is currently held by protected PID ${ownerPid}; skipping kill during reap.`,
            );
            this.audit({
              event: 'refused_protected_pid',
              reason: `Port ${port} owner PID ${ownerPid} is protected`,
              pid: ownerPid,
              port,
            });
            continue;
          }

          const safeToProceed =
            ownedPids.has(ownerPid) &&
            ((await this.verifyOwnedPid(pid, ownerPid)) || this.isKnownOwnedPid(ownerPid));

          if (!safeToProceed) {
            killswitchLogger.warn(
              `[Killswitch] Refusing to reap port ${port}: PID ${ownerPid} is outside the tracked process tree of PID ${pid}; ` +
                'skipping kill to avoid terminating a foreign process.',
            );
            this.audit({
              event: 'refused_foreign_port_owner',
              reason: `Port ${port} owner PID ${ownerPid} is not part of the tracked tree of PID ${pid}`,
              pid: ownerPid,
              port,
            });
            continue;
          }

            const killResult = await this.terminateProcessTree(ownerPid, {
              gracefulTimeoutMs: 500,
              sanitizeResources: false,
            });
            freedPids.push(ownerPid);
            if (killResult.success && !this.isProcessAlive(ownerPid)) {
              freedAnyOwner = true;
            }
            if (!killResult.success && !this.dryRunKill && this.isProcessAlive(ownerPid)) {
              killswitchLogger.warn(
                `[Killswitch] Reap kill for port ${port} (PID ${ownerPid}) did not fully succeed; the port may remain in use.`,
              );
            }
        }

        if (ownerPids.length === 0 || (freedAnyOwner && !this.dryRunKill)) {
          releasedPorts.push(port);
        }
      } catch (err) {
        killswitchLogger.warn(
          `[Killswitch] Port reap scan failed for port ${port} (tracked PID ${pid}): ${describeError(err)}; skipping release check.`,
        );
        this.audit({
          event: 'port_scan_failed',
          reason: `Port ${port} scan failed: ${describeError(err)}`,
          pid,
          port,
        });
      }
    }

    this.associatedPorts.delete(pid);
    return { releasedPorts, freedPids };
  }

  /**
   * Scans the OS for PIDs currently holding a LISTENING socket on the given
   * port. Returns an empty list when no listener exists or the scan fails.
   */
  private async scanListeningPortOwners(port: number): Promise<number[]> {
    if (typeof port !== 'number' || !Number.isInteger(port) || port <= 0 || port > 65535) {
      return [];
    }
    try {
      if (process.platform === 'win32') {
        const { stdout } = await execAsync('netstat -ano -p tcp', { windowsHide: true });
        return Array.from(new Set(parseNetstatListeningPids(stdout, port)));
      }
      // POSIX: restrict to LISTEN state so ESTABLISHED client sockets of
      // unrelated processes are never matched (bare `lsof -t -i :PORT` did).
      const { stdout } = await execFileAsync('lsof', ['-nP', '-t', `-iTCP:${port}`, '-sTCP:LISTEN']);
      return Array.from(new Set(parseLsofListeningPids(stdout)));
    } catch (err) {
      if (!isNoMatchExit(err)) {
        killswitchLogger.warn(
          `[Killswitch] Listening-port scan failed for port ${port}: ${describeError(err)}; assuming no reapable owner.`,
        );
        this.audit({
          event: 'port_scan_failed',
          reason: `Port ${port} scan failed: ${describeError(err)}`,
          port,
        });
      }
      return [];
    }
  }

  /**
   * Validates whether a file/directory path is strictly safe to purge automatically.
   *
   * ALLOWLIST GUARD (C2): a path is purgeable if and only if it resolves to a
   * location STRICTLY INSIDE one of the configured scratch roots:
   *
   * 1. the default scratch root `<os.tmpdir()>/zavorth-scratch`;
   * 2. a root configured via the `ZAVORTH_SCRATCH_ROOT` environment variable;
   * 3. roots registered at runtime through `registerScratchRoot()` (used by
   *    runtimes and tests that own their own scratch directories).
   *
   * Everything else is denied: home directories, the current working directory,
   * repository roots, drive roots (any letter), UNC shares, system directories
   * and the scratch roots themselves. The historical blocklist (which blocked
   * only /, /etc, /usr, C:\Windows, ...) was trivially bypassed by any path it
   * did not enumerate, so it was replaced wholesale by this allowlist.
   */
  public isSafeToPurgePath(targetPath: string): boolean {
    if (!targetPath || typeof targetPath !== 'string') {
      return false;
    }

    let resolved: string;
    try {
      resolved = path.resolve(targetPath);
    } catch {
      return false;
    }

    // Drive roots and UNC roots can never be purge targets.
    const rootOfResolved = path.parse(resolved).root;
    if (!rootOfResolved || resolved === rootOfResolved) {
      return false;
    }

    const caseInsensitive = process.platform === 'win32';
    const normalizeForCompare = (value: string): string =>
      caseInsensitive ? value.toLowerCase() : value;

    // Junctions/symlinks inside a scratch root could point outside it; the
    // lexical containment check cannot see that, so canonicalize through
    // realpath whenever the candidate exists. Absent paths are no-op for rm
    // anyway, and their lexical check above is the only signal we have.
    let canonicalCandidate = resolved;
    if (fs.existsSync(resolved)) {
      try {
        canonicalCandidate = fs.realpathSync(resolved);
      } catch {
        // Fail closed: a path we cannot canonicalize cannot be trusted.
        return false;
      }
    }

    const normalizedCandidate = normalizeForCompare(canonicalCandidate);
    for (const scratchRoot of this.resolveScratchRoots()) {
      let canonicalRoot = scratchRoot;
      if (fs.existsSync(scratchRoot)) {
        try {
          canonicalRoot = fs.realpathSync(scratchRoot);
        } catch {
          continue;
        }
      }
      const normalizedRoot = normalizeForCompare(canonicalRoot);
      // Strictly inside: the candidate must start with "<root><sep>" and not
      // be the root itself.
      if (
        normalizedCandidate.startsWith(normalizedRoot + path.sep) &&
        normalizedCandidate !== normalizedRoot
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Registers an explicit purge scratch root. Only paths strictly inside a
   * scratch root may be deleted by `purgeAssociatedResources()`.
   *
   * Returns the resolved root path, or null when the input is invalid (empty,
   * unresolvable, or a drive/UNC root - those can never be scratch roots).
   */
  public registerScratchRoot(dir: string): string | null {
    if (!dir || typeof dir !== 'string') {
      return null;
    }
    let resolved: string;
    try {
      resolved = path.resolve(dir);
    } catch {
      return null;
    }
    const rootOfResolved = path.parse(resolved).root;
    if (!rootOfResolved || resolved === rootOfResolved) {
      return null;
    }
    this.registeredScratchRoots.add(resolved);
    return resolved;
  }

  /**
   * Returns every currently effective scratch root (registered + env + default).
   */
  public getScratchRoots(): string[] {
    return this.resolveScratchRoots();
  }

  /**
   * Computes the effective scratch-root allowlist. The default root is always
   * included so the killswitch has at least one safe scratch area out of the box.
   */
  private resolveScratchRoots(): string[] {
    const roots = new Set<string>(this.registeredScratchRoots);

    const envRoot = process.env[SCRATCH_ROOT_ENV_VAR];
    if (envRoot) {
      try {
        const resolved = path.resolve(envRoot);
        if (resolved !== path.parse(resolved).root) {
          roots.add(resolved);
        } else {
          killswitchLogger.warn(
            `[Killswitch] Ignoring ${SCRATCH_ROOT_ENV_VAR}=${envRoot}: drive/UNC roots cannot be scratch roots.`,
          );
        }
      } catch {
        killswitchLogger.warn(`[Killswitch] Ignoring invalid ${SCRATCH_ROOT_ENV_VAR} value.`);
      }
    }

    try {
      roots.add(path.join(os.tmpdir(), DEFAULT_SCRATCH_ROOT_DIRNAME));
    } catch {
      killswitchLogger.warn(
        '[Killswitch] os.tmpdir() is unavailable; only explicitly registered scratch roots are purgeable.',
      );
    }

    return Array.from(roots);
  }

  /**
   * Clears internal state (useful for test isolation).
   *
   * Registered scratch roots are intentionally preserved: they are operator/test
   * configuration rather than per-run tracking state.
   */
  public clear(): void {
    this.trackedProcesses.clear();
    this.associatedResources.clear();
    this.associatedPorts.clear();
    this.unregisteredPids.clear();
    this.auditLog.length = 0;
    this.dryRunKill = false;
  }

  private async discoverWindowsProcessTree(rootPid: number): Promise<number[]> {
    const parentToChildren = new Map<number, number[]>();

    // Single OS snapshot via wmic (PowerShell fallback) shared with the
    // ancestry guard - see fetchWindowsParentMapAsync.
    const parentMap = await fetchWindowsParentMapAsync();
    if (parentMap) {
      for (const [childPid, parentPid] of parentMap.entries()) {
        const list = parentToChildren.get(parentPid) ?? [];
        list.push(childPid);
        parentToChildren.set(parentPid, list);
      }
    }

    const treePids: number[] = [];
    const collectChildren = (pid: number) => {
      const children = parentToChildren.get(pid) ?? [];
      for (const child of children) {
        collectChildren(child);
        if (!treePids.includes(child)) {
          treePids.push(child);
        }
      }
    };

    collectChildren(rootPid);
    return treePids;
  }

  private async discoverUnixProcessTree(rootPid: number): Promise<number[]> {
    const treePids: number[] = [];

    const recursePgrep = async (parentPid: number): Promise<void> => {
      try {
        const { stdout } = await execFileAsync('pgrep', ['-P', String(parentPid)]);
        const pids = stdout
          .trim()
          .split(/\s+/)
          .map((s) => parseInt(s, 10))
          .filter((n) => !isNaN(n) && n > 0);

        for (const childPid of pids) {
          await recursePgrep(childPid);
          if (!treePids.includes(childPid)) {
            treePids.push(childPid);
          }
        }
      } catch (err) {
        // pgrep exits with code 1 when a leaf PID has no children - that is a
        // normal termination of the recursion, not a failure worth warning on.
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          killswitchLogger.warn(
            `[Killswitch] pgrep is unavailable on this system; tree discovery for PID ${parentPid} limited to the parent.`,
          );
        }
      }
    };

    await recursePgrep(rootPid);
    return treePids;
  }

  private safeSendSignal(pid: number, signal: NodeJS.Signals): boolean {
    if (this.isProtectedPid(pid)) {
      killswitchLogger.warn(`[Killswitch] Skipped ${signal} to protected PID ${pid}.`);
      this.audit({
        event: 'refused_protected_pid',
        reason: `Skipped ${signal} to protected PID ${pid}`,
        pid,
      });
      return false;
    }

    if (this.isCachedOurAncestor(pid)) {
      killswitchLogger.error(
        `[Killswitch] Refused ${signal} to PID ${pid}: it is an ancestor of the current process.`,
      );
      this.audit({
        event: 'refused_ancestor_pid',
        reason: `Skipped ${signal} to ancestor PID ${pid}`,
        pid,
      });
      return false;
    }

    try {
      process.kill(pid, signal);
      return true;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'EPERM') {
        killswitchLogger.warn(
          `[Killswitch] Signal ${signal} to PID ${pid} failed: insufficient permissions; process left running.`,
        );
      }
      // ESRCH (already exited) is a normal race during termination - not a skip.
      return false;
    }
  }

  private markTrackedAsTerminated(rootPid: number): void {
    const tracked = this.trackedProcesses.get(rootPid);
    if (tracked) {
      tracked.status = 'TERMINATED';
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * H5 - verifyOwnedPid: confirms that `candidatePid` is provably owned by the
   * killswitch relative to `rootPid`.
   *
   * A candidate is owned when it IS the (registered) root, or when it is a
   * member of the root's known/discovered process tree. PIDs supplied by
   * untrusted sources (subagent heartbeats, policy metadata) must pass this
   * check before any termination attempt; refusal reasons are always logged.
   *
   * Returns false when rootPid is not a tracked root - ownership can only be
   * anchored to a PID the killswitch itself registered.
   */
  public async verifyOwnedPid(rootPid: number, candidatePid: number): Promise<boolean> {
    if (!isValidPid(rootPid) || !isValidPid(candidatePid)) {
      return false;
    }
    if (candidatePid === rootPid) {
      return this.trackedProcesses.has(rootPid);
    }
    const tracked = this.trackedProcesses.get(rootPid);
    if (!tracked) {
      return false;
    }
    if (tracked.knownTreePids.has(candidatePid)) {
      return true;
    }
    try {
      const tree = await this.discoverProcessTree(rootPid);
      return tree.includes(candidatePid);
    } catch (err) {
      killswitchLogger.warn(
        `[Killswitch] Ownership verification between root PID ${rootPid} and candidate PID ${candidatePid} failed: ${describeError(err)}; refusing to proceed.`,
      );
      return false;
    }
  }

  /**
   * True when the pid is provably ours: a member of any tracked root's known
   * tree, or explicitly unregistered within the grace window. (Registration as
   * a tracked root is checked separately via verifyOwnedPid(pid, pid).)
   */
  private isKnownOwnedPid(pid: number): boolean {
    if (!isValidPid(pid)) {
      return false;
    }
    const graceExpiresAt = this.unregisteredPids.get(pid);
    if (graceExpiresAt !== undefined) {
      if (graceExpiresAt > Date.now()) {
        return true;
      }
      this.unregisteredPids.delete(pid);
    }
    for (const tracked of this.trackedProcesses.values()) {
      if (tracked.knownTreePids.has(pid)) {
        return true;
      }
    }
    return false;
  }

  /**
   * H6 - walkPpidChain: walks the ancestor chain of `pid` upward (immediate
   * parent first). The first hop for the current process uses `process.ppid`;
   * deeper hops use OS calls (wmic/PowerShell on Windows, `ps` on POSIX) and
   * results are cached with a TTL so chains are not re-walked repeatedly.
   *
   * Returns [] for invalid pids; a walk that cannot resolve beyond the direct
   * parent (probe tools unavailable, e.g. under Wine) returns just what it
   * could prove - the guard then fails open for deeper ancestors, which is
   * safe in the "no kill" direction only when combined with the ownership
   * guard, because unknown pids must be registered to be killable anyway.
   */
  public async walkPpidChain(pid: number): Promise<number[]> {
    if (!isValidPid(pid)) {
      return [];
    }
    const now = Date.now();
    const cached = ppidChainCache.get(pid);
    if (cached && cached.expiresAt > now) {
      return cached.chain.slice();
    }

    const chain: number[] = [];
    const seen = new Set<number>([pid]);
    const recordAndContinue = (parent: number): boolean => {
      if (!isValidPid(parent) || seen.has(parent)) {
        return false;
      }
      chain.push(parent);
      seen.add(parent);
      // Stop once System / init is reached.
      return parent > 4;
    };

    if (process.platform === 'win32') {
      // A single cached snapshot of the OS parent map serves the whole chain.
      const parentMap = await fetchWindowsParentMapAsync();
      const parentOf = (target: number): number | null => {
        if (target === process.pid && process.ppid > 0) {
          return process.ppid;
        }
        return parentMap?.get(target) ?? null;
      };
      let parent = parentOf(pid);
      while (parent !== null && chain.length < MAX_ANCESTRY_WALK_DEPTH && recordAndContinue(parent)) {
        parent = parentOf(parent);
      }
    } else {
      let parent = await queryUnixParentPidAsync(pid);
      while (parent !== null && chain.length < MAX_ANCESTRY_WALK_DEPTH && recordAndContinue(parent)) {
        parent = await queryUnixParentPidAsync(parent);
      }
    }

    ppidChainCache.set(pid, { chain, expiresAt: now + PPID_CHAIN_CACHE_TTL_MS });
    return chain.slice();
  }

  /**
   * Synchronous ppid chain walk used by exit handlers; shares the TTL cache
   * with the async walker.
   */
  private walkPpidChainSync(pid: number): number[] {
    if (!isValidPid(pid)) {
      return [];
    }
    const now = Date.now();
    const cached = ppidChainCache.get(pid);
    if (cached && cached.expiresAt > now) {
      return cached.chain.slice();
    }

    const chain: number[] = [];
    const seen = new Set<number>([pid]);

    const recordParent = (parent: number | null): boolean => {
      if (parent === null || !isValidPid(parent) || seen.has(parent)) {
        return false;
      }
      chain.push(parent);
      seen.add(parent);
      // Stop once System / init is reached.
      return parent > 4;
    };

    if (process.platform === 'win32') {
      const parentMap = fetchWindowsParentMapSync();
      const parentOf = (target: number): number | null => {
        if (target === process.pid && process.ppid > 0) {
          return process.ppid;
        }
        return parentMap?.get(target) ?? null;
      };
      let parent = parentOf(pid);
      while (parent !== null && chain.length < MAX_ANCESTRY_WALK_DEPTH && recordParent(parent)) {
        parent = parentOf(parent);
      }
    } else {
      let parent = queryUnixParentPidSync(pid);
      while (parent !== null && chain.length < MAX_ANCESTRY_WALK_DEPTH && recordParent(parent)) {
        parent = queryUnixParentPidSync(parent);
      }
    }

    ppidChainCache.set(pid, { chain, expiresAt: now + PPID_CHAIN_CACHE_TTL_MS });
    return chain.slice();
  }

  /**
   * H6 - isOurAncestor: true when `pid` sits anywhere on the ancestor chain of
   * the current process (i.e. terminating it would walk a tree that contains
   * this process and everything between).
   */
  public async isOurAncestor(pid: number): Promise<boolean> {
    if (!isValidPid(pid) || pid === process.pid) {
      return false;
    }
    const chain = await this.walkPpidChain(process.pid);
    return chain.includes(pid);
  }

  /**
   * Cache-only consult used in synchronous/hot paths (safeSendSignal, sync
   * emergency stop). Returns false when the ancestry chain has not been
   * pre-warmed yet - the async guard in terminateProcessTree is the
   * authoritative check.
   */
  private isCachedOurAncestor(pid: number): boolean {
    if (!isValidPid(pid) || pid === process.pid) {
      return false;
    }
    const cached = ppidChainCache.get(process.pid);
    if (!cached || cached.expiresAt <= Date.now()) {
      return false;
    }
    return cached.chain.includes(pid);
  }

  /**
   * Returns a snapshot of the audit ledger (security refusals and failures).
   */
  public getAuditLog(): readonly KillswitchAuditRecord[] {
    return this.auditLog.slice();
  }

  /** Appends an audit record to the ring buffer. */
  private audit(entry: Omit<KillswitchAuditRecord, 'timestamp'>): void {
    this.auditLog.push({ timestamp: Date.now(), ...entry });
    if (this.auditLog.length > AUDIT_LOG_MAX_ENTRIES) {
      this.auditLog.splice(0, this.auditLog.length - AUDIT_LOG_MAX_ENTRIES);
    }
  }

  /**
   * TEST ONLY - enables dry-run mode: every guard runs, but no kill command,
   * signal, reap or purge is actually executed. Used by test suites to prove
   * which processes WOULD be terminated without touching real ones.
   */
  public TEST_ONLY_setDryRunKill(enabled: boolean): void {
    this.dryRunKill = enabled === true;
  }

  /** TEST ONLY - reports whether dry-run mode is active. */
  public TEST_ONLY_isDryRunKill(): boolean {
    return this.dryRunKill;
  }

  /**
   * TEST ONLY - pure scan parsers exposed so test suites can verify the exact
   * netstat/lsof parsing contract (exact port matching, LISTEN-state only)
   * with fixture output, without spawning listeners.
   */
  public static readonly TEST_ONLY = {
    parseNetstatListeningRows: (stdout: string): readonly NetstatListeningRow[] =>
      parseNetstatListeningRows(stdout),
    parseNetstatListeningPidsForPort: (stdout: string, port: number): number[] =>
      parseNetstatListeningPids(stdout, port),
    parseLsofListeningPids: (stdout: string): number[] => parseLsofListeningPids(stdout),
  } as const;
}
