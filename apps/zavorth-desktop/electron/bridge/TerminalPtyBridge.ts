import { ipcMain, type BrowserWindow } from 'electron';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import {
  IPC_CHANNELS,
  type ExecutionIsolationMode,
  type PoolLimitsConfig,
  type TerminalClosePayload,
  type TerminalPoolStatus,
  type TerminalResizePayload,
  type TerminalStartPayload,
  type TerminalStartResult,
  type TerminalWritePayload,
} from '../../src/core/contracts/IpcContracts.js';
import { ensureSpawnHelperExecutable } from '../spawn-helper-perms.js';
import {
  createTerminalOutputGate,
  terminalLcCtype,
  type TerminalOutputGate,
} from './TerminalOutputGate.js';
import {
  createBackendPoolManager,
  LocalBackendQueueFullError,
  LocalBackendSlotWaitTimeoutError,
  stopManagedPoolProcess,
  waitForManagedPoolProcessExit,
  type BackendPoolManager,
  type ManagedPoolProcess,
  type ReleaseLocalBackendSlot,
} from './BackendPoolManager.js';

export interface NodePtyDisposable {
  dispose(): void;
}

export interface NodePtyInstance {
  readonly pid: number;
  write(data: string): void;
  resize(columns: number, rows: number): void;
  kill(signal?: string): void;
  onData(listener: (data: string) => void): NodePtyDisposable;
  onExit(listener: (event: { exitCode: number; signal?: number }) => void): NodePtyDisposable;
}

export interface NodePtyModule {
  spawn(
    file: string,
    args: string[],
    options: {
      name?: string;
      cols?: number;
      rows?: number;
      cwd?: string;
      env?: Record<string, string | undefined>;
    },
  ): NodePtyInstance;
}

export interface TerminalBackendResolution {
  readonly name: string;
  readonly label: string;
  readonly status: 'ready' | 'needs_setup' | 'unavailable';
  readonly executable?: string;
}

export type TerminalTransportMode = 'pty' | 'pipe';

export type PersistentShellStatusMode =
  | 'restored'
  | 'active'
  | 'disabled'
  | 'unsupported_isolation';

export interface PersistentShellInfo {
  readonly enabled: boolean;
  readonly supported: boolean;
  readonly restored: boolean;
  readonly mode: PersistentShellStatusMode;
  readonly stateKey?: string;
}

export interface PersistentShellSnapshot {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
  readonly updatedAt: number;
}

export interface TerminalPtyStartPayload extends TerminalStartPayload {
  readonly persistenceKey?: string;
  readonly restorePersistentState?: boolean;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

export interface TerminalPtyStartResult extends TerminalStartResult {
  readonly degraded: boolean;
  readonly transport: TerminalTransportMode;
  readonly degradedReason?: string;
  readonly persistentShell: PersistentShellInfo;
}

export interface TerminalPtyResizeResult {
  readonly resized: boolean;
  readonly degraded: boolean;
  readonly transport: TerminalTransportMode;
  readonly reason?: string;
}

export interface TerminalPtyBridgeOptions {
  readonly mainWindow: BrowserWindow;
  readonly workspaceRoot: string;
  readonly getPoolLimits: () => PoolLimitsConfig;
  readonly getExecutionPreferences: () => {
    readonly terminalBackend: string;
    readonly isolationMode: ExecutionIsolationMode;
    readonly persistentShell: boolean;
  };
  readonly resolveBackend: (preferred: string) => Promise<TerminalBackendResolution>;
  readonly probeExecutable: (commandName: string) => Promise<string | undefined>;
  readonly backendPool?: BackendPoolManager<ManagedPoolProcess>;
  readonly ptyModule?: NodePtyModule | null;
  readonly persistentStatePath?: string;
  readonly resolveProcessCwd?: (pid: number) => Promise<string | undefined>;
}

interface ManagedPtySession {
  readonly id: string;
  readonly poolKey: string;
  readonly poolHandle: ManagedPoolProcess;
  readonly pid?: number;
  readonly shell: string;
  cwd: string;
  readonly transport: TerminalTransportMode;
  readonly degraded: boolean;
  readonly stateKey?: string;
  readonly persistentEnabled: boolean;
  readonly customEnv: Record<string, string>;
  lastActivityAt: number;
  worktreeDir?: string;
  worktreeRepoRoot?: string;
  write: (data: string) => void;
  resize: (cols: number, rows: number) => TerminalPtyResizeResult;
  kill: () => void;
}

const requireFromHere = createRequire(import.meta.url);
const OSC7_CWD_PATTERN = /\x1b\]7;file:\/\/[^/\x07\x1b]*(\/[^\x07\x1b]+)(?:\x07|\x1b\\)/g;

let spawnHelperEnsured = false;

function resolveNodePtyRoot(): string | null {
  try {
    return path.dirname(requireFromHere.resolve('node-pty/package.json'));
  } catch {
    for (const candidate of [
      path.resolve(process.cwd(), 'node_modules/node-pty'),
      path.resolve(process.cwd(), '../../node_modules/node-pty'),
    ]) {
      if (fs.existsSync(path.join(candidate, 'package.json'))) {
        return candidate;
      }
    }
    return null;
  }
}

function ensureSpawnHelperOnce(): void {
  if (spawnHelperEnsured) {
    return;
  }
  spawnHelperEnsured = true;
  const root = resolveNodePtyRoot();
  if (!root) {
    return;
  }
  const result = ensureSpawnHelperExecutable(root);
  for (const failure of result.errors) {
    console.warn(`[terminal] spawn-helper fix failed for ${failure.path}: ${failure.error}`);
  }
}

function loadNodePty(): NodePtyModule | null {
  const candidates = [
    'node-pty',
    path.resolve(process.cwd(), 'node_modules/node-pty'),
    path.resolve(process.cwd(), '../../node_modules/node-pty'),
  ];
  for (const candidate of candidates) {
    try {
      const mod = requireFromHere(candidate) as Partial<NodePtyModule>;
      if (mod && typeof mod.spawn === 'function') {
        ensureSpawnHelperOnce();
        return mod as NodePtyModule;
      }
    } catch {
      // Try next resolution candidate.
    }
  }
  return null;
}

function runGit(cwd: string, args: readonly string[]): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('git', [...args], { cwd, timeout: 8000 }, (error) => {
      resolve(!error);
    });
  });
}

function resolveDefaultShellArgs(backendName: string): string[] {
  if (backendName === 'pwsh' || backendName === 'powershell') {
    return ['-NoLogo'];
  }
  return [];
}

function resolveDefaultShellCommand(backendName: string, executable?: string): string {
  if (executable) return executable;
  if (process.platform === 'win32') {
    if (backendName === 'cmd') return 'cmd.exe';
    if (backendName === 'pwsh') return 'pwsh.exe';
    if (backendName === 'wsl') return 'wsl.exe';
    if (backendName === 'bash') return 'bash.exe';
    return 'powershell.exe';
  }
  if (backendName === 'zsh') return 'zsh';
  if (backendName === 'sh') return 'sh';
  return process.env.SHELL || 'bash';
}

function parseOsc7Cwd(chunk: string, platform: NodeJS.Platform): string | undefined {
  let latest: string | undefined;
  OSC7_CWD_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = OSC7_CWD_PATTERN.exec(chunk)) !== null) {
    const rawUriPath = decodeURIComponent(match[1]);
    const candidate =
      platform === 'win32' && /^\/[a-zA-Z]:\//.test(rawUriPath)
        ? rawUriPath.slice(1)
        : rawUriPath;
    if (candidate && fs.existsSync(candidate)) {
      latest = path.resolve(candidate);
    }
  }
  return latest;
}

function sanitizeCustomEnv(
  raw: Readonly<Record<string, string | undefined>> | undefined,
): Record<string, string> {
  if (!raw) return {};
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string' && key.trim().length > 0) {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Persists working-directory and custom environment snapshots per workspace key
 * for direct persistent-shell sessions.
 */
export class PersistentShellStateStore {
  readonly #entries = new Map<string, PersistentShellSnapshot>();
  readonly #filePath?: string;

  constructor(filePath?: string) {
    this.#filePath = filePath;
    if (filePath) {
      this.#loadFromDisk(filePath);
    }
  }

  get(key: string): PersistentShellSnapshot | undefined {
    return this.#entries.get(key);
  }

  set(key: string, snapshot: PersistentShellSnapshot): void {
    this.#entries.set(key, snapshot);
    this.#saveToDisk();
  }

  delete(key: string): void {
    if (this.#entries.delete(key)) {
      this.#saveToDisk();
    }
  }

  #loadFromDisk(filePath: string): void {
    try {
      if (!fs.existsSync(filePath)) return;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
        const record = value as Record<string, unknown>;
        if (typeof record.cwd !== 'string' || !record.cwd.trim()) continue;
        const env =
          record.env && typeof record.env === 'object' && !Array.isArray(record.env)
            ? sanitizeCustomEnv(record.env as Record<string, string | undefined>)
            : {};
        const updatedAt = typeof record.updatedAt === 'number' ? record.updatedAt : Date.now();
        this.#entries.set(key, { cwd: record.cwd, env, updatedAt });
      }
    } catch {
      // Ignore corrupt persistent shell cache and start clean.
    }
  }

  #saveToDisk(): void {
    if (!this.#filePath) return;
    try {
      fs.mkdirSync(path.dirname(this.#filePath), { recursive: true });
      const payload: Record<string, PersistentShellSnapshot> = {};
      for (const [key, snapshot] of this.#entries.entries()) {
        payload[key] = snapshot;
      }
      const tmpPath = `${this.#filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.#filePath);
    } catch {
      // Best-effort persistence; in-memory state remains authoritative for this process.
    }
  }
}

function awaitPipeChildSpawn(child: ChildProcess): Promise<void> {
  if (typeof child.pid === 'number' && child.pid > 0) {
    return Promise.resolve();
  }
  if (typeof child.once !== 'function') {
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      child.removeListener('spawn', onSpawn);
      child.removeListener('error', onError);
      child.removeListener('exit', onEarlyExit);
      if (err) reject(err);
      else resolve();
    };
    const onSpawn = () => finish();
    const onError = (err: Error) => finish(err);
    const onEarlyExit = (code: number | null) =>
      finish(new Error(`terminal.spawn_exited_early: code=${code ?? 'null'}`));
    child.once('spawn', onSpawn);
    child.once('error', onError);
    child.once('exit', onEarlyExit);
  });
}

export function registerTerminalPtyBridge(options: TerminalPtyBridgeOptions): {
  readonly updatePoolLimits: (next: PoolLimitsConfig) => void;
  readonly getPoolStatus: () => TerminalPoolStatus;
  readonly getPersistentShellState: (stateKey: string) => PersistentShellSnapshot | undefined;
  readonly cleanup: () => void;
} {
  const sessions = new Map<string, ManagedPtySession>();
  // Pre-attach output gates: the PTY emits before the renderer subscribes
  // (it subscribes only after the start IPC resolves), so early output and
  // an early exit are retained until `TERMINAL_ATTACH` or the bounded
  // auto-attach timer fires.
  const outputGates = new Map<string, TerminalOutputGate>();
  const gateTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const persistentStateStore = new PersistentShellStateStore(options.persistentStatePath);
  const nodePty = options.ptyModule !== undefined ? options.ptyModule : loadNodePty();
  let poolLimits: PoolLimitsConfig = { ...options.getPoolLimits() };
  const ownsBackendPool = !options.backendPool;
  const backendPool =
    options.backendPool ??
    createBackendPoolManager<ManagedPoolProcess>({
      initialLimits: poolLimits,
      stopChild: stopManagedPoolProcess,
      waitForExit: waitForManagedPoolProcessExit,
    });
  let sessionCounter = 0;
  let leaseCounter = 0;

  const terminalPoolKey = (sessionId: string): string => `terminal::${sessionId}`;

  const cleanupWorktree = (worktreeDir?: string, repoRoot?: string): void => {
    if (!worktreeDir) return;
    if (repoRoot) {
      execFile('git', ['worktree', 'remove', '--force', worktreeDir], { cwd: repoRoot, timeout: 5000 }, () => {
        try {
          if (fs.existsSync(worktreeDir)) {
            fs.rmSync(worktreeDir, { recursive: true, force: true });
          }
        } catch {
          // Best-effort cleanup for ephemeral worktree directory.
        }
      });
      return;
    }
    try {
      if (fs.existsSync(worktreeDir)) {
        fs.rmSync(worktreeDir, { recursive: true, force: true });
      }
    } catch {
      // Best-effort cleanup.
    }
  };

  const persistSessionSnapshot = (session: ManagedPtySession, explicitCwd?: string): void => {
    if (!session.persistentEnabled || !session.stateKey) return;
    const resolvedCwd = explicitCwd ?? session.cwd;
    if (!resolvedCwd || !fs.existsSync(resolvedCwd)) return;
    persistentStateStore.set(session.stateKey, {
      cwd: path.resolve(resolvedCwd),
      env: { ...session.customEnv },
      updatedAt: Date.now(),
    });
  };

  const discardGate = (sessionId: string): void => {
    outputGates.delete(sessionId);
    const timer = gateTimers.get(sessionId);
    if (timer) {
      clearTimeout(timer);
      gateTimers.delete(sessionId);
    }
  };

  const finalizeSessionExit = (session: ManagedPtySession): void => {
    if (!sessions.delete(session.id)) return;
    discardGate(session.id);
    backendPool.handleProcessExited(session.poolKey, session.poolHandle);
    persistSessionSnapshot(session);
    const worktreeDir = session.worktreeDir;
    const repoRoot = session.worktreeRepoRoot;
    session.worktreeDir = undefined;
    session.worktreeRepoRoot = undefined;
    cleanupWorktree(worktreeDir, repoRoot);
  };

  const destroySession = (sessionId: string): boolean => {
    const session = sessions.get(sessionId);
    if (!session) return false;
    finalizeSessionExit(session);
    try {
      session.kill();
    } catch {
      // Ignore errors killing already-exited PTY process.
    }
    return true;
  };

  const reapIdleSessions = (): number => {
    const now = Date.now();
    const expiredIds: string[] = [];
    for (const [id, session] of sessions.entries()) {
      if (now - session.lastActivityAt >= poolLimits.idleMs) {
        expiredIds.push(id);
      }
    }
    let reaped = 0;
    for (const id of expiredIds) {
      if (destroySession(id)) reaped += 1;
    }
    return reaped;
  };

  const idleTimer = setInterval(() => {
    reapIdleSessions();
  }, 5_000);
  if (typeof idleTimer.unref === 'function') {
    idleTimer.unref();
  }

  const sendToRenderer = (channel: string, payload: unknown): void => {
    if (options.mainWindow.isDestroyed() || options.mainWindow.webContents.isDestroyed()) {
      return;
    }
    options.mainWindow.webContents.send(channel, payload);
  };

  const TERMINAL_ATTACH_AUTO_MS = 2_000;

  const createGateFor = (sessionId: string, flushExit: (exitCode: number) => void): TerminalOutputGate => {
    const gate = createTerminalOutputGate({
      sendData: (data) => sendToRenderer(`zavorth:terminal:data:${sessionId}`, data),
      sendExit: (payload) => flushExit(payload.code ?? 0),
      onExitFlushed: () => undefined,
    });
    outputGates.set(sessionId, gate);
    // Bounded auto-attach: a renderer that never attaches still receives
    // the flush instead of a permanently buffered session.
    const timer = setTimeout(() => {
      gateTimers.delete(sessionId);
      gate.attach();
    }, TERMINAL_ATTACH_AUTO_MS);
    timer.unref?.();
    gateTimers.set(sessionId, timer);
    return gate;
  };

  const attachGate = (sessionId: string): void => {
    const timer = gateTimers.get(sessionId);
    if (timer) {
      clearTimeout(timer);
      gateTimers.delete(sessionId);
    }
    outputGates.get(sessionId)?.attach();
  };

  const handleTerminalStart = async (
    _event: Electron.IpcMainInvokeEvent,
    payload?: TerminalPtyStartPayload,
  ): Promise<TerminalPtyStartResult> => {
    poolLimits = { ...options.getPoolLimits() };
    reapIdleSessions();

    // Reserve capacity synchronously in the single shared BackendPoolManager before the first await.
    leaseCounter += 1;
    const pendingLeaseKey = `terminal::lease-${leaseCounter}`;
    const spawnRequest = backendPool.requestLocalSlot(pendingLeaseKey, 'foreground', {
      waitIfFull: false,
    });
    let releaseSlot!: ReleaseLocalBackendSlot;
    try {
      releaseSlot = await spawnRequest.acquired;
    } catch (err) {
      if (err instanceof LocalBackendSlotWaitTimeoutError || err instanceof LocalBackendQueueFullError) {
        throw new Error(`terminal.pool_limit_reached: maxBackends=${backendPool.getLimits().maxBackends}`);
      }
      throw err;
    }

    let registeredInPool = false;
    let worktreeDir: string | undefined;
    let worktreeRepoRoot: string | undefined;

    try {
      const execPrefs = options.getExecutionPreferences();
      const baseCwd =
        payload?.cwd && fs.existsSync(payload.cwd)
          ? path.resolve(payload.cwd)
          : path.resolve(options.workspaceRoot);

      const cols = Math.max(20, Math.min(400, Math.floor(payload?.cols ?? 80)));
      const rows = Math.max(5, Math.min(200, Math.floor(payload?.rows ?? 24)));

      let effectiveCwd = baseCwd;
      let command = '';
      let args: string[] = [];
      let shellLabel = execPrefs.terminalBackend;

      if (execPrefs.isolationMode === 'temp-worktree') {
        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-wt-'));
        const created = await runGit(baseCwd, ['worktree', 'add', '--detach', tempDir, 'HEAD']);
        if (!created) {
          cleanupWorktree(tempDir);
          throw new Error('isolation.temp_worktree_unavailable');
        }
        worktreeDir = tempDir;
        worktreeRepoRoot = baseCwd;
        effectiveCwd = tempDir;
        const backend = await options.resolveBackend(execPrefs.terminalBackend);
        if (backend.status !== 'ready') {
          throw new Error(`terminal.backend_unavailable: ${backend.name} (${backend.status})`);
        }
        command = resolveDefaultShellCommand(backend.name, backend.executable);
        args = resolveDefaultShellArgs(backend.name);
        shellLabel = `${backend.name} (worktree)`;
      } else if (execPrefs.isolationMode === 'wsl') {
        const wslBin = await options.probeExecutable(process.platform === 'win32' ? 'wsl.exe' : 'wsl');
        if (!wslBin) {
          throw new Error('isolation.wsl_unavailable');
        }
        command = wslBin;
        args = [];
        shellLabel = 'wsl';
      } else if (execPrefs.isolationMode === 'docker') {
        const dockerBin = await options.probeExecutable(
          process.platform === 'win32' ? 'docker.exe' : 'docker',
        );
        if (!dockerBin) {
          throw new Error('isolation.docker_unavailable');
        }
        command = dockerBin;
        args = [
          'run',
          '--rm',
          '-i',
          '-v',
          `${baseCwd}:/workspace`,
          '-w',
          '/workspace',
          'alpine:latest',
          '/bin/sh',
        ];
        shellLabel = 'docker';
      } else {
        const backend = await options.resolveBackend(execPrefs.terminalBackend);
        if (backend.status !== 'ready') {
          throw new Error(`terminal.backend_unavailable: ${backend.name} (${backend.status})`);
        }
        command = resolveDefaultShellCommand(backend.name, backend.executable);
        args = resolveDefaultShellArgs(backend.name);
        shellLabel = backend.name;
      }

      // Honest persistent-shell restoration and semantics.
      const isDirectMode = execPrefs.isolationMode === 'direct';
      const stateKey = isDirectMode ? (payload?.persistenceKey ?? baseCwd) : undefined;
      const incomingCustomEnv = sanitizeCustomEnv(payload?.env);
      let persistentInfo: PersistentShellInfo;
      let restoredEnv: Record<string, string> = { ...incomingCustomEnv };

      if (!execPrefs.persistentShell) {
        persistentInfo = {
          enabled: false,
          supported: isDirectMode,
          restored: false,
          mode: 'disabled',
        };
      } else if (!isDirectMode) {
        persistentInfo = {
          enabled: true,
          supported: false,
          restored: false,
          mode: 'unsupported_isolation',
        };
      } else {
        const prior =
          payload?.restorePersistentState !== false && stateKey
            ? persistentStateStore.get(stateKey)
            : undefined;
        let didRestore = false;
        if (prior) {
          if (fs.existsSync(prior.cwd)) {
            effectiveCwd = path.resolve(prior.cwd);
            didRestore = true;
          }
          if (Object.keys(prior.env).length > 0) {
            restoredEnv = { ...prior.env, ...incomingCustomEnv };
            didRestore = true;
          }
        }
        if (stateKey) {
          persistentStateStore.set(stateKey, {
            cwd: effectiveCwd,
            env: { ...restoredEnv },
            updatedAt: Date.now(),
          });
        }
        persistentInfo = {
          enabled: true,
          supported: true,
          restored: didRestore,
          mode: didRestore ? 'restored' : 'active',
          stateKey,
        };
      }

      sessionCounter += 1;
      const sessionId = `pty-${Date.now()}-${sessionCounter}`;
      const env: Record<string, string | undefined> = {
        ...process.env,
        ...restoredEnv,
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor',
        // Explicit locale avoids glibc `setlocale: LC_CTYPE` warnings from
        // login shells inheriting a stripped-down desktop environment.
        LC_CTYPE: terminalLcCtype(process.env, process.platform),
      };

      const updateCwdFromChunk = (session: ManagedPtySession, text: string): void => {
        const parsedCwd = parseOsc7Cwd(text, process.platform);
        if (parsedCwd) {
          session.cwd = parsedCwd;
          persistSessionSnapshot(session, parsedCwd);
        }
      };

      const poolKey = terminalPoolKey(sessionId);

      if (nodePty) {
        const ptyProcess = nodePty.spawn(command, args, {
          name: 'xterm-256color',
          cols,
          rows,
          cwd: effectiveCwd,
          env,
        });

        let ptyExited = false;
        const ptyExitResolvers: Array<() => void> = [];
        const poolHandle: ManagedPoolProcess = {
          pid: ptyProcess.pid,
          kill: () => {
            ptyProcess.kill();
          },
          waitForExit: () =>
            ptyExited
              ? Promise.resolve()
              : new Promise<void>((resolve) => {
                  ptyExitResolvers.push(resolve);
                }),
        };

        const managed: ManagedPtySession = {
          id: sessionId,
          poolKey,
          poolHandle,
          pid: ptyProcess.pid,
          shell: shellLabel,
          cwd: effectiveCwd,
          transport: 'pty',
          degraded: false,
          stateKey,
          persistentEnabled: execPrefs.persistentShell && isDirectMode,
          customEnv: { ...restoredEnv },
          lastActivityAt: Date.now(),
          worktreeDir,
          worktreeRepoRoot,
          write: (data: string) => {
            managed.lastActivityAt = Date.now();
            backendPool.touch(poolKey, managed.lastActivityAt);
            ptyProcess.write(data);
          },
          resize: (nextCols: number, nextRows: number): TerminalPtyResizeResult => {
            managed.lastActivityAt = Date.now();
            backendPool.touch(poolKey, managed.lastActivityAt);
            ptyProcess.resize(nextCols, nextRows);
            return { resized: true, degraded: false, transport: 'pty' };
          },
          kill: () => {
            ptyProcess.kill();
          },
        };

        sessions.set(sessionId, managed);
        registeredInPool = true;
        backendPool.registerSpawnedBackend(poolKey, {
          process: poolHandle,
          pid: ptyProcess.pid,
          kind: 'local',
          spawnPriority: 'foreground',
          spawnRequest,
          releaseSlot,
          lastActiveAt: managed.lastActivityAt,
        });

        const flushPtyExit = (exitCode: number): void => {
          const resolveCwdPromise =
            managed.persistentEnabled && options.resolveProcessCwd && managed.pid
              ? options.resolveProcessCwd(managed.pid).catch(() => undefined)
              : Promise.resolve(undefined);
          void resolveCwdPromise.then((liveCwd) => {
            if (liveCwd && fs.existsSync(liveCwd)) {
              managed.cwd = path.resolve(liveCwd);
            }
            finalizeSessionExit(managed);
            sendToRenderer(`zavorth:terminal:exit:${sessionId}`, exitCode);
          });
        };
        const outputGate = createGateFor(sessionId, flushPtyExit);

        ptyProcess.onData((data) => {
          managed.lastActivityAt = Date.now();
          backendPool.touch(poolKey, managed.lastActivityAt);
          updateCwdFromChunk(managed, data);
          outputGate.data(data);
        });

        ptyProcess.onExit(({ exitCode }) => {
          ptyExited = true;
          while (ptyExitResolvers.length > 0) {
            ptyExitResolvers.pop()?.();
          }
          outputGate.exit({ code: exitCode, signal: null });
        });

        return {
          sessionId,
          shell: shellLabel,
          cwd: effectiveCwd,
          degraded: false,
          transport: 'pty',
          persistentShell: persistentInfo,
        };
      }

      // Degraded interactive pipe fallback when native node-pty is unavailable.
      const child: ChildProcess = spawn(command, args, {
        cwd: effectiveCwd,
        env: env as NodeJS.ProcessEnv,
        stdio: 'pipe',
        windowsHide: true,
      });

      let spawnSettled = false;
      const poolHandleFallback: ManagedPoolProcess = {
        get pid() {
          return child.pid;
        },
        get exitCode() {
          return child.exitCode;
        },
        get killed() {
          return child.killed;
        },
        kill: (signal) => {
          child.kill(signal);
        },
        waitForExit: () => waitForManagedPoolProcessExit(child),
      };
      const managedFallback: ManagedPtySession = {
        id: sessionId,
        poolKey,
        poolHandle: poolHandleFallback,
        pid: child.pid,
        shell: shellLabel,
        cwd: effectiveCwd,
        transport: 'pipe',
        degraded: true,
        stateKey,
        persistentEnabled: execPrefs.persistentShell && isDirectMode,
        customEnv: { ...restoredEnv },
        lastActivityAt: Date.now(),
        worktreeDir,
        worktreeRepoRoot,
        write: (data: string) => {
          managedFallback.lastActivityAt = Date.now();
          backendPool.touch(poolKey, managedFallback.lastActivityAt);
          if (child.stdin && !child.stdin.destroyed) {
            child.stdin.write(data);
          }
        },
        resize: (): TerminalPtyResizeResult => {
          managedFallback.lastActivityAt = Date.now();
          backendPool.touch(poolKey, managedFallback.lastActivityAt);
          return {
            resized: false,
            degraded: true,
            transport: 'pipe',
            reason: 'pipe_transport_no_pty_resize',
          };
        },
        kill: () => {
          child.kill();
        },
      };

      // Attach error listener immediately so spawn/runtime errors never become unhandled EventEmitter crashes.
      child.on('error', (err) => {
        if (!spawnSettled) {
          return;
        }
        finalizeSessionExit(managedFallback);
        sendToRenderer(
          `zavorth:terminal:data:${sessionId}`,
          `\r\n[Terminal process error: ${err.message}]\r\n`,
        );
        sendToRenderer(`zavorth:terminal:exit:${sessionId}`, 1);
      });

      await awaitPipeChildSpawn(child);
      spawnSettled = true;

      sessions.set(sessionId, managedFallback);
      registeredInPool = true;
      backendPool.registerSpawnedBackend(poolKey, {
        process: poolHandleFallback,
        pid: child.pid,
        kind: 'local',
        spawnPriority: 'foreground',
        spawnRequest,
        releaseSlot,
        lastActiveAt: managedFallback.lastActivityAt,
      });
      const pipeOutputGate = createGateFor(sessionId, (exitCode) => {
        finalizeSessionExit(managedFallback);
        sendToRenderer(`zavorth:terminal:exit:${sessionId}`, exitCode);
      });
      child.stdout?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf-8');
        managedFallback.lastActivityAt = Date.now();
        backendPool.touch(poolKey, managedFallback.lastActivityAt);
        updateCwdFromChunk(managedFallback, text);
        pipeOutputGate.data(text);
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf-8');
        managedFallback.lastActivityAt = Date.now();
        backendPool.touch(poolKey, managedFallback.lastActivityAt);
        pipeOutputGate.data(text);
      });
      child.on('exit', (code) => {
        pipeOutputGate.exit({ code: code ?? 0, signal: null });
      });

      return {
        sessionId,
        shell: shellLabel,
        cwd: effectiveCwd,
        degraded: true,
        transport: 'pipe',
        degradedReason: 'node_pty_unavailable',
        persistentShell: persistentInfo,
      };
    } catch (err) {
      cleanupWorktree(worktreeDir, worktreeRepoRoot);
      if (!registeredInPool) {
        releaseSlot();
      }
      throw err;
    }
  };

  const handleTerminalWrite = (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalWritePayload,
  ): void => {
    const session = payload?.sessionId ? sessions.get(payload.sessionId) : undefined;
    if (!session || typeof payload.data !== 'string') return;
    session.write(payload.data);
  };

  const handleTerminalResize = (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalResizePayload,
  ): TerminalPtyResizeResult | void => {
    const session = payload?.sessionId ? sessions.get(payload.sessionId) : undefined;
    if (!session) return;
    const cols = Math.floor(payload.cols);
    const rows = Math.floor(payload.rows);
    if (!Number.isFinite(cols) || !Number.isFinite(rows) || cols < 1 || rows < 1 || cols > 500 || rows > 500) {
      return;
    }
    return session.resize(cols, rows);
  };

  const handleTerminalClose = (
    _event: Electron.IpcMainInvokeEvent,
    payload: TerminalClosePayload,
  ): void => {
    if (payload?.sessionId) {
      destroySession(payload.sessionId);
    }
  };

  const handleTerminalAttach = (
    _event: Electron.IpcMainInvokeEvent,
    payload?: { readonly sessionId?: string },
  ): void => {
    if (payload?.sessionId) {
      attachGate(payload.sessionId);
    }
  };

  const getPoolStatus = (): TerminalPoolStatus => {
    const poolSnapshot = backendPool.getStatus();
    return {
      activeCount: poolSnapshot.activeSlots,
      maxBackends: poolSnapshot.limits.maxBackends,
      idleMs: poolSnapshot.limits.idleMs,
      sessionIds: Array.from(sessions.keys()),
    };
  };

  const handlePoolStatus = (): TerminalPoolStatus => getPoolStatus();

  ipcMain.handle(IPC_CHANNELS.TERMINAL_START, handleTerminalStart);
  ipcMain.handle(IPC_CHANNELS.TERMINAL_WRITE, handleTerminalWrite);
  ipcMain.handle(IPC_CHANNELS.TERMINAL_RESIZE, handleTerminalResize);
  ipcMain.handle(IPC_CHANNELS.TERMINAL_CLOSE, handleTerminalClose);
  ipcMain.handle(IPC_CHANNELS.TERMINAL_ATTACH, handleTerminalAttach);
  ipcMain.handle(IPC_CHANNELS.TERMINAL_POOL_STATUS, handlePoolStatus);

  return {
    updatePoolLimits: (next: PoolLimitsConfig) => {
      if (ownsBackendPool) {
        poolLimits = backendPool.setLimits(next);
      } else {
        poolLimits = { ...backendPool.getLimits() };
      }
      reapIdleSessions();
    },
    getPoolStatus,
    getPersistentShellState: (stateKey: string) => persistentStateStore.get(stateKey),
    cleanup: () => {
      clearInterval(idleTimer);
      for (const id of Array.from(sessions.keys())) {
        destroySession(id);
      }
      if (ownsBackendPool) {
        void backendPool.dispose();
      }
      ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_START);
      ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_WRITE);
      ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_RESIZE);
      ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_CLOSE);
      ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_ATTACH);
      ipcMain.removeHandler(IPC_CHANNELS.TERMINAL_POOL_STATUS);
    },
  };
}
