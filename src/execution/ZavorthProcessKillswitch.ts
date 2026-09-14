import { exec, execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import process from 'node:process';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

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
  readonly errors?: string[];
}

/**
 * Core interface contract for OS-level process management and termination.
 */
export interface IProcessKillswitch {
  registerProcess(pid: number, command?: string, parentPid?: number): void;
  unregisterProcess(pid: number): void;
  discoverProcessTree(rootPid: number): Promise<number[]>;
  terminateProcessTree(
    rootPid: number,
    options?: { gracefulTimeoutMs?: number },
  ): Promise<{ killedPids: number[]; success: boolean }>;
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
   */
  public unregisterProcess(pid: number): void {
    this.trackedProcesses.delete(pid);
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
    } catch {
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
   */
  public async terminateProcessTree(
    rootPid: number,
    options: { gracefulTimeoutMs?: number } = {},
  ): Promise<{ killedPids: number[]; success: boolean }> {
    if (typeof rootPid !== 'number' || rootPid <= 0) {
      return { killedPids: [], success: false };
    }

    if (this.isProtectedPid(rootPid)) {
      throw new Error(`Security invariant violation: Cannot terminate protected PID ${rootPid}.`);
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

    const killedPids: number[] = [];

    // 2. Graceful termination attempt (if gracefulTimeoutMs > 0)
    if (gracefulTimeoutMs > 0) {
      if (isWindows) {
        // Attempt soft taskkill without /F or SIGINT
        try {
          await execAsync(`taskkill /PID ${rootPid} /T`);
        } catch {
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
        } catch {
          // Fall back to individual forceful kill
          for (const pid of remainingPids) {
            try {
              await execAsync(`taskkill /PID ${pid} /F`);
            } catch {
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

    const isRootDead = !this.isProcessAlive(rootPid);
    return {
      killedPids,
      success: isRootDead,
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

    for (const rootPid of this.trackedProcesses.keys()) {
      if (this.isProtectedPid(rootPid)) {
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
      } catch {
        // Suppress errors during exit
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
   * Clears internal state (useful for test isolation).
   */
  public clear(): void {
    this.trackedProcesses.clear();
  }

  private async discoverWindowsProcessTree(rootPid: number): Promise<number[]> {
    const parentToChildren = new Map<number, number[]>();

    try {
      // Query WMIC / PowerShell for process relationships
      const { stdout } = await execAsync(
        'wmic process get ProcessId,ParentProcessId /format:csv',
        { windowsHide: true },
      );

      const lines = stdout.trim().split(/\r?\n/);
      for (const line of lines) {
        const parts = line.split(',');
        if (parts.length >= 3) {
          const parent = parseInt(parts[1]?.trim() ?? '', 10);
          const child = parseInt(parts[2]?.trim() ?? '', 10);
          if (!isNaN(parent) && !isNaN(child) && parent > 0 && child > 0) {
            const list = parentToChildren.get(parent) ?? [];
            list.push(child);
            parentToChildren.set(parent, list);
          }
        }
      }
    } catch {
      // Fallback via PowerShell Get-CimInstance if WMIC is unavailable
      try {
        const { stdout } = await execAsync(
          'powershell -NoProfile -Command "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId | ConvertTo-Csv -NoTypeInformation"',
          { windowsHide: true },
        );
        const lines = stdout.trim().split(/\r?\n/);
        for (const line of lines) {
          const cleaned = line.replace(/"/g, '');
          const [childStr, parentStr] = cleaned.split(',');
          const child = parseInt(childStr?.trim() ?? '', 10);
          const parent = parseInt(parentStr?.trim() ?? '', 10);
          if (!isNaN(parent) && !isNaN(child) && parent > 0 && child > 0) {
            const list = parentToChildren.get(parent) ?? [];
            list.push(child);
            parentToChildren.set(parent, list);
          }
        }
      } catch {
        // Suppress parsing errors, return root if alive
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
      } catch {
        // pgrep returns exit code 1 when no child processes exist
      }
    };

    await recursePgrep(rootPid);
    return treePids;
  }

  private safeSendSignal(pid: number, signal: NodeJS.Signals): boolean {
    if (this.isProtectedPid(pid)) {
      return false;
    }

    try {
      process.kill(pid, signal);
      return true;
    } catch {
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
}
