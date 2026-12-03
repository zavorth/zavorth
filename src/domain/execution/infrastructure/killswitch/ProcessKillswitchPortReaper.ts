import { exec, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import process from 'node:process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../../../../logger.js';
import {
  describeError,
  isNoMatchExit,
  parseLsofListeningPids,
  parseNetstatListeningPids,
  parseNetstatListeningRows,
} from './ProcessKillswitchProcessTree.js';
import type { KillswitchAuditRecord } from './ZavorthProcessKillswitch.js';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);
const killswitchLogger = createLogger('killswitch');

export const DEFAULT_SCRATCH_ROOT_DIRNAME = 'zavorth-scratch';
export const SCRATCH_ROOT_ENV_VAR = 'ZAVORTH_SCRATCH_ROOT';

/**
 * A scratch root must never be a filesystem root. Windows-style roots are
 * recognized on every host because `path.resolve` treats them as relative
 * names on POSIX and would otherwise register something like `<cwd>/C:\`.
 */
function isFilesystemRootPath(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  if (/^[a-zA-Z]:[\\/]*$/.test(trimmed)) {
    return true;
  }
  if (/^\\\\[^\\/]+[\\/][^\\/]+[\\/]*$/.test(trimmed)) {
    return true;
  }
  try {
    const resolved = path.resolve(trimmed);
    const root = path.parse(resolved).root;
    return Boolean(root) && resolved === root;
  } catch {
    return false;
  }
}

export interface PortReaperContext {
  associatedPorts: Map<number, Set<number>>;
  associatedResources: Map<number, Set<string>>;
  registeredScratchRoots: Set<string>;
  trackedProcesses: Map<number, { knownTreePids: Set<number> }>;
  isProtectedPid(pid: number): boolean;
  isProcessAlive(pid: number): boolean;
  verifyOwnedPid(rootPid: number, candidatePid: number): Promise<boolean>;
  isKnownOwnedPid(pid: number): boolean;
  discoverProcessTree(pid: number): Promise<number[]>;
  terminateProcessTree(
    pid: number,
    options?: { gracefulTimeoutMs?: number; sanitizeResources?: boolean },
  ): Promise<{ success: boolean }>;
  audit(entry: Omit<KillswitchAuditRecord, 'timestamp'>): void;
  isDryRunKill(): boolean;
}

export class ProcessKillswitchPortReaper {
  private readonly context: PortReaperContext;

  constructor(context: PortReaperContext) {
    this.context = context;
  }

  public registerScratchRoot(dir: string): string | null {
    if (!dir || typeof dir !== 'string') {
      return null;
    }
    if (isFilesystemRootPath(dir)) {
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
    this.context.registeredScratchRoots.add(resolved);
    return resolved;
  }

  public getScratchRoots(): string[] {
    return this.resolveScratchRoots();
  }

  public resolveScratchRoots(): string[] {
    const roots = new Set<string>(this.context.registeredScratchRoots);

    const envRoot = process.env[SCRATCH_ROOT_ENV_VAR];
    if (envRoot) {
      if (isFilesystemRootPath(envRoot)) {
        killswitchLogger.warn(
          `[Killswitch] Ignoring ${SCRATCH_ROOT_ENV_VAR}=${envRoot}: drive/UNC roots cannot be scratch roots.`,
        );
      } else {
        try {
          roots.add(path.resolve(envRoot));
        } catch {
          killswitchLogger.warn(`[Killswitch] Ignoring invalid ${SCRATCH_ROOT_ENV_VAR} value.`);
        }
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

    const rootOfResolved = path.parse(resolved).root;
    if (!rootOfResolved || resolved === rootOfResolved) {
      return false;
    }

    const caseInsensitive = process.platform === 'win32';
    const normalizeForCompare = (value: string): string =>
      caseInsensitive ? value.toLowerCase() : value;

    let canonicalCandidate = resolved;
    if (fs.existsSync(resolved)) {
      try {
        canonicalCandidate = fs.realpathSync(resolved);
      } catch {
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
      if (
        normalizedCandidate.startsWith(normalizedRoot + path.sep) &&
        normalizedCandidate !== normalizedRoot
      ) {
        return true;
      }
    }
    return false;
  }

  public async purgeAssociatedResources(pid: number): Promise<{ purged: string[]; failed: string[] }> {
    const resources = this.context.associatedResources.get(pid);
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
        this.context.audit({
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
        this.context.audit({
          event: 'purge_failed',
          reason: `Purge failed: ${describeError(err)}`,
          pid,
          resourcePath,
        });
        failed.push(resourcePath);
      }
    }

    this.context.associatedResources.delete(pid);
    return { purged, failed };
  }

  public async scanListeningPortOwners(port: number): Promise<number[]> {
    if (typeof port !== 'number' || !Number.isInteger(port) || port <= 0 || port > 65535) {
      return [];
    }
    try {
      if (process.platform === 'win32') {
        const { stdout } = await execAsync('netstat -ano -p tcp', { windowsHide: true });
        return Array.from(new Set(parseNetstatListeningPids(stdout, port)));
      }
      const { stdout } = await execFileAsync('lsof', ['-nP', '-t', `-iTCP:${port}`, '-sTCP:LISTEN']);
      return Array.from(new Set(parseLsofListeningPids(stdout)));
    } catch (err) {
      if (!isNoMatchExit(err)) {
        killswitchLogger.warn(
          `[Killswitch] Listening-port scan failed for port ${port}: ${describeError(err)}; assuming no reapable owner.`,
        );
        this.context.audit({
          event: 'port_scan_failed',
          reason: `Port ${port} scan failed: ${describeError(err)}`,
          port,
        });
      }
      return [];
    }
  }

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
      const existing = this.context.associatedPorts.get(pid) ?? new Set<number>();
      for (const p of discoveredPorts) {
        existing.add(p);
      }
      this.context.associatedPorts.set(pid, existing);
    }

    return discoveredPorts;
  }

  public async reapListeningPorts(pid: number): Promise<{ releasedPorts: number[]; freedPids: number[] }> {
    const ports = this.context.associatedPorts.get(pid);
    if (!ports || ports.size === 0) {
      return { releasedPorts: [], freedPids: [] };
    }

    const ownedPids = new Set<number>([pid]);
    const tracked = this.context.trackedProcesses.get(pid);
    if (tracked) {
      for (const treePid of tracked.knownTreePids) {
        ownedPids.add(treePid);
      }
      try {
        for (const discovered of await this.context.discoverProcessTree(pid)) {
          ownedPids.add(discovered);
        }
      } catch (err) {
        killswitchLogger.warn(
          `[Killswitch] Tree discovery failed for PID ${pid} while reaping ports: ${describeError(err)}; using previously known tree PIDs only.`,
        );
      }
    } else if (!this.context.isKnownOwnedPid(pid)) {
      killswitchLogger.warn(
        `[Killswitch] Refusing to reap ports for PID ${pid}: PID is not part of the tracked process set; skipping ${ports.size} registered port(s).`,
      );
      this.context.audit({
        event: 'refused_untracked_pid',
        reason: `Port reap refused: PID ${pid} is not in the tracked process set`,
        pid,
      });
      this.context.associatedPorts.delete(pid);
      return { releasedPorts: [], freedPids: [] };
    }

    const releasedPorts: number[] = [];
    const freedPids: number[] = [];

    for (const port of Array.from(ports)) {
      try {
        const ownerPids = await this.scanListeningPortOwners(port);
        let freedAnyOwner = false;

        for (const ownerPid of ownerPids) {
          if (this.context.isProtectedPid(ownerPid)) {
            killswitchLogger.warn(
              `[Killswitch] Port ${port} is currently held by protected PID ${ownerPid}; skipping kill during reap.`,
            );
            this.context.audit({
              event: 'refused_protected_pid',
              reason: `Port ${port} owner PID ${ownerPid} is protected`,
              pid: ownerPid,
              port,
            });
            continue;
          }

          const safeToProceed =
            ownedPids.has(ownerPid) &&
            ((await this.context.verifyOwnedPid(pid, ownerPid)) || this.context.isKnownOwnedPid(ownerPid));

          if (!safeToProceed) {
            killswitchLogger.warn(
              `[Killswitch] Refusing to reap port ${port}: PID ${ownerPid} is outside the tracked process tree of PID ${pid}; ` +
                'skipping kill to avoid terminating a foreign process.',
            );
            this.context.audit({
              event: 'refused_foreign_port_owner',
              reason: `Port ${port} owner PID ${ownerPid} is not part of the tracked tree of PID ${pid}`,
              pid: ownerPid,
              port,
            });
            continue;
          }

          const killResult = await this.context.terminateProcessTree(ownerPid, {
            gracefulTimeoutMs: 500,
            sanitizeResources: false,
          });
          freedPids.push(ownerPid);
          if (killResult.success && !this.context.isProcessAlive(ownerPid)) {
            freedAnyOwner = true;
          }
          if (!killResult.success && !this.context.isDryRunKill() && this.context.isProcessAlive(ownerPid)) {
            killswitchLogger.warn(
              `[Killswitch] Reap kill for port ${port} (PID ${ownerPid}) did not fully succeed; the port may remain in use.`,
            );
          }
        }

        if (ownerPids.length === 0 || (freedAnyOwner && !this.context.isDryRunKill())) {
          releasedPorts.push(port);
        }
      } catch (err) {
        killswitchLogger.warn(
          `[Killswitch] Port reap scan failed for port ${port} (tracked PID ${pid}): ${describeError(err)}; skipping release check.`,
        );
        this.context.audit({
          event: 'port_scan_failed',
          reason: `Port ${port} scan failed: ${describeError(err)}`,
          pid,
          port,
        });
      }
    }

    this.context.associatedPorts.delete(pid);
    return { releasedPorts, freedPids };
  }
}
