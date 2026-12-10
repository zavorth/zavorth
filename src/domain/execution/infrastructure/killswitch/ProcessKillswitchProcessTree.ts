import { exec, execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import process from 'node:process';
import { createLogger } from '../../../../logger.js';
import { logger } from '../../../../logger.js';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);
const killswitchLogger = createLogger('killswitch');

const PPID_CHAIN_CACHE_TTL_MS = 30_000;
const WINDOWS_PARENT_MAP_CACHE_TTL_MS = 10_000;
const MAX_ANCESTRY_WALK_DEPTH = 32;

export interface NetstatListeningRow {
  readonly pid: number;
  readonly port: number;
}

interface PpidChainCacheEntry {
  readonly chain: number[];
  readonly expiresAt: number;
}

const ppidChainCache = new Map<number, PpidChainCacheEntry>();
let windowsParentMapCache: { map: Map<number, number>; expiresAt: number } | null = null;
let ancestryProbeUnavailableWarned = false;

export function isValidPid(pid: number): boolean {
  return typeof pid === 'number' && Number.isInteger(pid) && pid > 0;
}

export function describeError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function isNoMatchExit(err: unknown): boolean {
  const e = err as { code?: string | number; stdout?: string | Buffer; stderr?: string | Buffer };
  return e.code === 1 && !String(e.stderr ?? '').trim() && !String(e.stdout ?? '').trim();
}

export function warnAncestryProbeUnavailableOnce(tool: string): void {
  if (ancestryProbeUnavailableWarned) {
    return;
  }
  ancestryProbeUnavailableWarned = true;
  killswitchLogger.warn(
    `[Killswitch] Ancestry probe tool (${tool}) is unavailable on this system. Ancestor guards will degrade to direct parent only.`,
  );
}

export function isToolMissingError(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | undefined)?.code;
  return code === 'ENOENT';
}

export function parseNetstatListeningRows(stdout: string): NetstatListeningRow[] {
  const rows: NetstatListeningRow[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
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

export function parseNetstatListeningPids(stdout: string, port: number): number[] {
  return parseNetstatListeningRows(stdout)
    .filter((row) => row.port === port)
    .map((row) => row.pid);
}

export function parseLsofListeningPids(stdout: string): number[] {
  return stdout
    .trim()
    .split(/\s+/)
    .map((entry) => parseInt(entry, 10))
    .filter((pid) => isValidPid(pid));
}

export function parseWmicCsvParentMap(stdout: string): Map<number, number> {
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

export function parsePowerShellCsvParentMap(stdout: string): Map<number, number> {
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

export function readCachedWindowsParentMap(): Map<number, number> | null {
  if (windowsParentMapCache && windowsParentMapCache.expiresAt > Date.now()) {
    return windowsParentMapCache.map;
  }
  windowsParentMapCache = null;
  return null;
}

export function storeCachedWindowsParentMap(map: Map<number, number>): void {
  windowsParentMapCache = { map, expiresAt: Date.now() + WINDOWS_PARENT_MAP_CACHE_TTL_MS };
}

export async function fetchWindowsParentMapAsync(): Promise<Map<number, number> | null> {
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
  } catch (error) { logger.debug('wmic unavailable; fall through.', error); }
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

export function fetchWindowsParentMapSync(): Map<number, number> | null {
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
  } catch (error) { logger.debug('wmic unavailable; fall through.', error); }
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

export async function queryUnixParentPidAsync(pid: number): Promise<number | null> {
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

export function queryUnixParentPidSync(pid: number): number | null {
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

export function clearAncestryCaches(): void {
  ppidChainCache.clear();
  windowsParentMapCache = null;
}

export function getCachedAncestryEntriesCount(): number {
  return ppidChainCache.size;
}

export async function walkPpidChain(pid: number): Promise<number[]> {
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
    return parent > 4;
  };

  if (process.platform === 'win32') {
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

export function walkPpidChainSync(pid: number): number[] {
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

export async function isOurAncestor(pid: number): Promise<boolean> {
  if (!isValidPid(pid) || pid === process.pid) {
    return false;
  }
  const chain = await walkPpidChain(process.pid);
  return chain.includes(pid);
}

export function isCachedOurAncestor(pid: number): boolean {
  if (!isValidPid(pid) || pid === process.pid) {
    return false;
  }
  const cached = ppidChainCache.get(process.pid);
  if (!cached || cached.expiresAt <= Date.now()) {
    return false;
  }
  return cached.chain.includes(pid);
}

export async function discoverWindowsProcessTree(rootPid: number): Promise<number[]> {
  const parentToChildren = new Map<number, number[]>();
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

export async function discoverUnixProcessTree(rootPid: number): Promise<number[]> {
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

export interface ProcessTreeTerminationResult {
  readonly rootPid: number;
  readonly discoveredDescendants: readonly number[];
  readonly terminatedPids: readonly number[];
  readonly skippedProtectedPids: readonly number[];
  readonly usedForceKill: boolean;
}

export interface ProcessMemorySample {
  readonly pid: number;
  readonly rssKb: number;
  readonly timestampMs: number;
}

/**
 * Safely terminates an entire process tree (children first, then rootPid)
 * while refusing to touch `process.pid` or any ancestor PID in our PPID chain.
 */
export async function terminateProcessTreeSafely(
  rootPid: number,
  options?: {
    readonly graceMs?: number;
    readonly signalPid?: (pid: number, signal: NodeJS.Signals | number) => void;
    readonly sleepMs?: (ms: number) => Promise<void>;
    readonly discoverDescendants?: (rootPid: number) => Promise<number[]>;
  },
): Promise<ProcessTreeTerminationResult> {
  if (!isValidPid(rootPid)) {
    return {
      rootPid,
      discoveredDescendants: [],
      terminatedPids: [],
      skippedProtectedPids: [],
      usedForceKill: false,
    };
  }

  const descendants = options?.discoverDescendants
    ? await options.discoverDescendants(rootPid)
    : process.platform === 'win32'
      ? await discoverWindowsProcessTree(rootPid)
      : await discoverUnixProcessTree(rootPid);

  const rawTargets = [...descendants, rootPid];
  const protectedPids: number[] = [];
  const safeTargets: number[] = [];

  for (const pid of rawTargets) {
    if (pid === process.pid || (await isOurAncestor(pid))) {
      protectedPids.push(pid);
    } else if (!safeTargets.includes(pid)) {
      safeTargets.push(pid);
    }
  }

  const signalFn = options?.signalPid ?? ((pid, sig) => process.kill(pid, sig));
  const sleepFn = options?.sleepMs ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const graceMs = Math.max(0, options?.graceMs ?? 350);

  const terminatedPids: number[] = [];
  let usedForceKill = false;

  for (const pid of safeTargets) {
    try {
      signalFn(pid, 'SIGTERM');
      terminatedPids.push(pid);
    } catch (error) { logger.debug('Process may already have exited cleanly.', error); }
  }

  if (graceMs > 0 && terminatedPids.length > 0) {
    await sleepFn(graceMs);
  }

  for (const pid of safeTargets) {
    try {
      // Probe liveness (signal 0 throws ESRCH when already gone).
      signalFn(pid, 0);
      signalFn(pid, 'SIGKILL');
      usedForceKill = true;
    } catch (error) { logger.debug('Already terminated.', error); }
  }

  return {
    rootPid,
    discoveredDescendants: descendants,
    terminatedPids,
    skippedProtectedPids: protectedPids,
    usedForceKill,
  };
}

/**
 * Queries resident memory (in KB) for a single PID cross-platform.
 */
export async function sampleProcessMemoryKb(pid: number): Promise<ProcessMemorySample | null> {
  if (!isValidPid(pid)) return null;
  if (pid === process.pid) {
    return {
      pid,
      rssKb: Math.round(process.memoryUsage().rss / 1024),
      timestampMs: Date.now(),
    };
  }
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH']);
      const line = stdout.trim().split(/\r?\n/)[0] ?? '';
      const cols = line.split('","');
      const memRaw = cols[4]?.replace(/[^0-9]/g, '') ?? '';
      const kb = parseInt(memRaw, 10);
      return Number.isFinite(kb) ? { pid, rssKb: kb, timestampMs: Date.now() } : null;
    }
    const { stdout } = await execFileAsync('ps', ['-o', 'rss=', '-p', String(pid)]);
    const kb = parseInt(stdout.trim(), 10);
    return Number.isFinite(kb) ? { pid, rssKb: kb, timestampMs: Date.now() } : null;
  } catch {
    return null;
  }
}

/**
 * Checks total RSS memory across `rootPid` and all descendants; if the ceiling
 * is exceeded, terminates the tree safely to protect host stability.
 */
export async function enforceChildMemoryCeiling(
  rootPid: number,
  maxTotalRssKb: number,
  options?: {
    readonly sampler?: (pid: number) => Promise<ProcessMemorySample | null>;
    readonly terminator?: (pid: number) => Promise<ProcessTreeTerminationResult>;
  },
): Promise<{
  readonly exceeded: boolean;
  readonly totalRssKb: number;
  readonly termination?: ProcessTreeTerminationResult;
}> {
  if (!isValidPid(rootPid) || maxTotalRssKb <= 0) {
    return { exceeded: false, totalRssKb: 0 };
  }
  const sampler = options?.sampler ?? sampleProcessMemoryKb;
  const descendants =
    process.platform === 'win32'
      ? await discoverWindowsProcessTree(rootPid)
      : await discoverUnixProcessTree(rootPid);
  const pids = [...new Set([rootPid, ...descendants])];

  let totalRssKb = 0;
  for (const pid of pids) {
    const sample = await sampler(pid);
    if (sample) totalRssKb += sample.rssKb;
  }

  if (totalRssKb > maxTotalRssKb) {
    const termination = options?.terminator
      ? await options.terminator(rootPid)
      : await terminateProcessTreeSafely(rootPid);
    return { exceeded: true, totalRssKb, termination };
  }

  return { exceeded: false, totalRssKb };
}
