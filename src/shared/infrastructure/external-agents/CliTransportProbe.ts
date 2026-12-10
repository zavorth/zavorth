/**
 * Probe for command-line external agent transports.
 *
 * Resolves the command on PATH, then checks whether the binary answers a
 * non-interactive help flag. A help answer means a non-interactive entry
 * point likely exists; interactive-only binaries typically hang or exit
 * non-zero here, which is the intended signal.
 *
 * Security note: the help probe executes the declared binary. Callers must
 * gate this behind operator consent (the external agent onboarding flow owns
 * that gate). Use `options.skipHelpProbe` for existence-only checks.
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, dirname, extname } from 'node:path';
import { isWindows } from './TransportRuntime.js';
import { spawnCommand, spawnNativeCommand } from '../../../shared/runtime/core/CommandSpawn.js';
import type { TransportProbeDetail, TransportProbeRequest } from '../../../domain/ecosystem/domain/external-agents/TransportProbeResult.js';
import { logger } from '../../../logger.js';

const HELP_FLAGS: readonly string[] = ['--help', '-h', '--version'];
const PROBE_TIMEOUT_MS = 8_000;
const MAX_CAPTURE_BYTES = 64 * 1024;
const WINDOWS_EXEC_EXT_PRIORITY: Readonly<Record<string, number>> = {
  '.exe': 0,
  '.com': 1,
  '.cmd': 2,
  '.bat': 3,
  '.ps1': 4,
};

/**
 * Ranks Windows PATH binary candidates so native executables and batch wrappers
 * (.exe > .com > .cmd > .bat > .ps1) are tried before extensionless POSIX shims,
 * and filters out extensionless shims that share a directory and stem with a
 * native Windows wrapper.
 */
export function rankWindowsBinaryCandidates(candidates: readonly string[]): string[] {
  const unique = Array.from(new Set(candidates.map((c) => c.trim()).filter(Boolean)));
  const nativeStems = new Set<string>();
  for (const candidate of unique) {
    const ext = extname(candidate).toLowerCase();
    if (ext in WINDOWS_EXEC_EXT_PRIORITY) {
      const stem = `${dirname(candidate).toLowerCase()}::${basename(candidate, ext).toLowerCase()}`;
      nativeStems.add(stem);
    }
  }
  const filtered = unique.filter((candidate) => {
    const ext = extname(candidate).toLowerCase();
    if (ext !== '') return true;
    const stem = `${dirname(candidate).toLowerCase()}::${basename(candidate).toLowerCase()}`;
    return !nativeStems.has(stem);
  });
  return filtered.sort((a, b) => {
    const extA = extname(a).toLowerCase();
    const extB = extname(b).toLowerCase();
    const rankA = extA in WINDOWS_EXEC_EXT_PRIORITY ? WINDOWS_EXEC_EXT_PRIORITY[extA] : extA === '' ? 6 : 5;
    const rankB = extB in WINDOWS_EXEC_EXT_PRIORITY ? WINDOWS_EXEC_EXT_PRIORITY[extB] : extB === '' ? 6 : 5;
    return rankA - rankB;
  });
}

export type CliProcessRun = {
  exitCode: number | null;
  output: string;
};

export type CliTransportProbeRuntime = {
  locateBinaries?: (command: string) => Promise<string[]>;
  runProcess?: (command: string, args: readonly string[], timeoutMs: number, cwd: string | null) => Promise<CliProcessRun>;
};

export type CliProbeOptions = {
  /** Skips executing the binary; presence on PATH alone yields a degraded verdict. */
  skipHelpProbe?: boolean;
};

function defaultLocateBinaries(command: string): Promise<string[]> {
  // An absolute/relative path must be checked directly: `where`/`which` only
  // resolve bare names against PATH and reject path-like patterns.
  const looksLikePath = /[\\/]/u.test(command) || /^[A-Za-z]:/u.test(command);
  if (looksLikePath) {
    return Promise.resolve(existsSync(command) ? [command] : []);
  }
  return new Promise((resolve) => {
    const locator = isWindows() ? 'where.exe' : 'which';
    const child = spawn(locator, [command], { shell: false, windowsHide: true });
    let output = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      if (output.length < MAX_CAPTURE_BYTES) output += chunk.toString('utf8');
    });
    child.on('error', () => resolve([]));
    child.on('close', (code) => {
      if (code !== 0) {
        resolve([]);
        return;
      }
      const candidates = output
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      resolve(isWindows() ? rankWindowsBinaryCandidates(candidates) : candidates);
    });
  });
}

function defaultRunProcess(command: string, args: readonly string[], timeoutMs: number, cwd: string | null): Promise<CliProcessRun> {
  return new Promise((resolve) => {
    let output = '';
    let settled = false;
    const spawnOptions = {
      shell: false,
      windowsHide: true,
      cwd: cwd ?? undefined,
      stdio: ['ignore', 'pipe', 'pipe'] as ['ignore', 'pipe', 'pipe'],
    };
    const ext = isWindows() ? extname(command).toLowerCase() : '';
    const child = !isWindows()
      ? spawnCommand(command, [...args], spawnOptions)
      : ext === '.exe' || ext === '.com'
        ? spawnNativeCommand(command, [...args], spawnOptions)
        : ext === '.ps1'
          ? spawnNativeCommand(
              'powershell.exe',
              ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', command, ...args],
              spawnOptions,
            )
          : spawnCommand(command, [...args], spawnOptions);

    const finish = (exitCode: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.removeAllListeners();
      try {
        if (exitCode === null && child.exitCode === null && child.signalCode === null) {
          child.kill();
        }
      } catch (error) { logger.debug('process already gone', error); }
      resolve({ exitCode, output });
    };

    const timer = setTimeout(() => finish(null), timeoutMs);
    child.stdout?.on('data', (chunk: Buffer) => {
      if (output.length < MAX_CAPTURE_BYTES) output += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (output.length < MAX_CAPTURE_BYTES) output += chunk.toString('utf8');
    });
    child.on('error', (error: unknown) => {
      output += error instanceof Error ? error.message : String(error);
      finish(null);
    });
    child.on('close', (code) => finish(code));
  });
}

export class CliTransportProbe {
  public readonly kind = 'cli' as const;
  private readonly locateBinaries: (command: string) => Promise<string[]>;
  private readonly runProcess: (command: string, args: readonly string[], timeoutMs: number, cwd: string | null) => Promise<CliProcessRun>;

  constructor(runtime: CliTransportProbeRuntime = {}) {
    this.locateBinaries = runtime.locateBinaries ?? defaultLocateBinaries;
    this.runProcess = runtime.runProcess ?? defaultRunProcess;
  }

  public async probe(
    request: TransportProbeRequest,
    timeoutMs = PROBE_TIMEOUT_MS,
    options: CliProbeOptions = {},
  ): Promise<TransportProbeDetail> {
    const startedAt = new Date().toISOString();
    const begin = Date.now();
    const command = request.command?.trim() ?? null;

    if (!command) {
      return { kind: this.kind, status: 'unavailable', at: startedAt, latencyMs: null, error: 'No command declared for cli probe.', metadata: {} };
    }

    let candidates: string[];
    try {
      candidates = await this.locateBinaries(command);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const permissionDenied = /EACCES|EPERM|permission denied/iu.test(message);
      return {
        kind: this.kind,
        status: 'unavailable',
        at: startedAt,
        latencyMs: Date.now() - begin,
        error: permissionDenied ? `Command "${command}" is not executable (permission denied).` : `Failed to locate "${command}": ${message}`,
        metadata: {},
      };
    }

    if (candidates.length === 0) {
      return {
        kind: this.kind,
        status: 'unavailable',
        at: startedAt,
        latencyMs: Date.now() - begin,
        error: `Command not found on PATH: ${command}`,
        metadata: {},
      };
    }

    if (options.skipHelpProbe) {
      return {
        kind: this.kind,
        status: 'degraded',
        at: startedAt,
        latencyMs: Date.now() - begin,
        error: `Found ${candidates[0]}; help probe skipped (presence verified only).`,
        metadata: { path: candidates[0], candidateCount: String(candidates.length) },
      };
    }

    let lastExitCode: number | null = null;
    // PATH lookup may return several candidates (Windows "where" lists every
    // match); a broken first candidate must not fail the whole probe.
    for (const candidate of candidates) {
      for (const flag of HELP_FLAGS) {
        const run = await this.runProcess(candidate, [flag], timeoutMs, request.cwd ?? null);
        if (run.exitCode === 0) {
          return {
            kind: this.kind,
            status: 'ok',
            at: startedAt,
            latencyMs: Date.now() - begin,
            error: null,
            metadata: { path: candidate, helpFlag: flag },
          };
        }
        lastExitCode = run.exitCode;
      }
    }

    return {
      kind: this.kind,
      status: 'unavailable',
      at: startedAt,
      latencyMs: Date.now() - begin,
      error: `Command "${command}" found at ${candidates[0]} but neither ${HELP_FLAGS.join(' nor ')} answered within ${timeoutMs}ms (last exit code: ${lastExitCode ?? 'timeout'}).`,
      metadata: { path: candidates[0], candidateCount: String(candidates.length) },
    };
  }
}
