import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IPC_CHANNELS } from '../src/core/contracts/IpcContracts.js';

const handlers = new Map<string, (...args: unknown[]) => unknown>();
const sentMessages: Array<{ channel: string; payload: unknown }> = [];

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, fn: (...args: unknown[]) => unknown) => {
      handlers.set(channel, fn);
    }),
    removeHandler: vi.fn((channel: string) => {
      handlers.delete(channel);
    }),
  },
}));

import {
  registerTerminalPtyBridge,
  type NodePtyInstance,
  type NodePtyModule,
  type TerminalPtyStartResult,
  type TerminalPtyResizeResult,
} from '../electron/bridge/TerminalPtyBridge.js';

function createFakePtyModule(): {
  mod: NodePtyModule;
  instances: Array<{
    writes: string[];
    resizes: Array<{ cols: number; rows: number }>;
    killed: boolean;
    cwd?: string;
    env?: Record<string, string | undefined>;
    emitData: (data: string) => void;
    emitExit: (code: number) => void;
  }>;
} {
  const instances: Array<{
    writes: string[];
    resizes: Array<{ cols: number; rows: number }>;
    killed: boolean;
    cwd?: string;
    env?: Record<string, string | undefined>;
    emitData: (data: string) => void;
    emitExit: (code: number) => void;
  }> = [];

  const mod: NodePtyModule = {
    spawn: vi.fn((_file, _args, opts) => {
      let onDataCb: ((data: string) => void) | null = null;
      let onExitCb: ((e: { exitCode: number }) => void) | null = null;
      const tracker = {
        writes: [] as string[],
        resizes: [] as Array<{ cols: number; rows: number }>,
        killed: false,
        cwd: opts.cwd,
        env: opts.env,
        emitData: (data: string) => onDataCb?.(data),
        emitExit: (exitCode: number) => onExitCb?.({ exitCode }),
      };
      instances.push(tracker);
      const instance: NodePtyInstance = {
        pid: 1000 + instances.length,
        write: (data: string) => tracker.writes.push(data),
        resize: (cols: number, rows: number) => tracker.resizes.push({ cols, rows }),
        kill: () => {
          tracker.killed = true;
        },
        onData: (cb) => {
          onDataCb = cb;
          return { dispose: () => { onDataCb = null; } };
        },
        onExit: (cb) => {
          onExitCb = cb;
          return { dispose: () => { onExitCb = null; } };
        },
      };
      return instance;
    }),
  };
  return { mod, instances };
}

function createMockWindow() {
  return {
    isDestroyed: () => false,
    webContents: {
      isDestroyed: () => false,
      send: (channel: string, payload: unknown) => {
        sentMessages.push({ channel, payload });
      },
    },
  } as never;
}

describe('TerminalPtyBridge pool limits and IPC lifecycle', () => {
  beforeEach(() => {
    handlers.clear();
    sentMessages.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('spawns sessions up to maxBackends, writes/resizes, and closes cleanly', async () => {
    const fakePty = createFakePtyModule();
    const bridge = registerTerminalPtyBridge({
      mainWindow: createMockWindow(),
      workspaceRoot: process.cwd(),
      getPoolLimits: () => ({ maxBackends: 2, idleMs: 60_000 }),
      getExecutionPreferences: () => ({
        terminalBackend: 'powershell',
        isolationMode: 'direct',
        persistentShell: true,
      }),
      resolveBackend: async () => ({
        name: 'powershell',
        label: 'Windows PowerShell',
        status: 'ready',
      }),
      probeExecutable: async () => undefined,
      ptyModule: fakePty.mod,
    });

    try {
      const start = handlers.get(IPC_CHANNELS.TERMINAL_START)!;
      const write = handlers.get(IPC_CHANNELS.TERMINAL_WRITE)!;
      const resize = handlers.get(IPC_CHANNELS.TERMINAL_RESIZE)!;
      const close = handlers.get(IPC_CHANNELS.TERMINAL_CLOSE)!;
      const status = handlers.get(IPC_CHANNELS.TERMINAL_POOL_STATUS)!;

      const s1 = (await start({}, { cols: 80, rows: 24 })) as TerminalPtyStartResult;
      const s2 = (await start({}, { cols: 80, rows: 24 })) as TerminalPtyStartResult;
      expect(s1.shell).toBe('powershell');
      expect(s1.degraded).toBe(false);
      expect(s1.transport).toBe('pty');
      expect((status({}) as { activeCount: number }).activeCount).toBe(2);

      await expect(start({}, { cols: 80, rows: 24 })).rejects.toThrow(/terminal\.pool_limit_reached/);

      write({}, { sessionId: s1.sessionId, data: 'echo ZAVORTH_PTY_UNIT_OK\r' });
      const resizeOutcome = resize({}, { sessionId: s1.sessionId, cols: 100, rows: 30 }) as TerminalPtyResizeResult;
      expect(resizeOutcome).toEqual({ resized: true, degraded: false, transport: 'pty' });
      fakePty.instances[0].emitData('ZAVORTH_PTY_UNIT_OK');
      expect(fakePty.instances[0].writes).toEqual(['echo ZAVORTH_PTY_UNIT_OK\r']);
      expect(fakePty.instances[0].resizes).toEqual([{ cols: 100, rows: 30 }]);
      // The renderer attaches after subscribing; pre-attach output flushes then.
      handlers.get(IPC_CHANNELS.TERMINAL_ATTACH)!({}, { sessionId: s1.sessionId });
      expect(sentMessages).toContainEqual({
        channel: `zavorth:terminal:data:${s1.sessionId}`,
        payload: 'ZAVORTH_PTY_UNIT_OK',
      });

      close({}, { sessionId: s1.sessionId });
      expect(fakePty.instances[0].killed).toBe(true);
      expect((status({}) as { activeCount: number }).activeCount).toBe(1);

      const s3 = (await start({}, { cols: 80, rows: 24 })) as TerminalPtyStartResult;
      expect(s3.sessionId).toBeTruthy();
      close({}, { sessionId: s2.sessionId });
      close({}, { sessionId: s3.sessionId });
    } finally {
      bridge.cleanup();
    }
  });

  it('reaps idle sessions automatically when idleMs expires', async () => {
    vi.useFakeTimers();
    const fakePty = createFakePtyModule();
    const bridge = registerTerminalPtyBridge({
      mainWindow: createMockWindow(),
      workspaceRoot: process.cwd(),
      getPoolLimits: () => ({ maxBackends: 2, idleMs: 10_000 }),
      getExecutionPreferences: () => ({
        terminalBackend: 'powershell',
        isolationMode: 'direct',
        persistentShell: true,
      }),
      resolveBackend: async () => ({ name: 'powershell', label: 'PowerShell', status: 'ready' }),
      probeExecutable: async () => undefined,
      ptyModule: fakePty.mod,
    });

    try {
      const start = handlers.get(IPC_CHANNELS.TERMINAL_START)!;
      const status = handlers.get(IPC_CHANNELS.TERMINAL_POOL_STATUS)!;
      await start({}, { cols: 80, rows: 24 });
      expect((status({}) as { activeCount: number }).activeCount).toBe(1);

      vi.advanceTimersByTime(15_000);
      expect(fakePty.instances[0].killed).toBe(true);
      expect((status({}) as { activeCount: number }).activeCount).toBe(0);
    } finally {
      bridge.cleanup();
    }
  });

  it('reserves PTY leases synchronously before first await and releases on start failure', async () => {
    const fakePty = createFakePtyModule();
    let resolveBackendCalls = 0;
    let releaseFirstBackend!: () => void;
    let failNextBackend = false;

    const bridge = registerTerminalPtyBridge({
      mainWindow: createMockWindow(),
      workspaceRoot: process.cwd(),
      getPoolLimits: () => ({ maxBackends: 2, idleMs: 60_000 }),
      getExecutionPreferences: () => ({
        terminalBackend: 'powershell',
        isolationMode: 'direct',
        persistentShell: false,
      }),
      resolveBackend: async () => {
        resolveBackendCalls += 1;
        if (resolveBackendCalls === 1) {
          await new Promise<void>((resolve) => {
            releaseFirstBackend = resolve;
          });
        }
        if (failNextBackend) {
          return { name: 'powershell', label: 'PowerShell', status: 'needs_setup' };
        }
        return { name: 'powershell', label: 'PowerShell', status: 'ready' };
      },
      probeExecutable: async () => undefined,
      ptyModule: fakePty.mod,
    });

    try {
      const start = handlers.get(IPC_CHANNELS.TERMINAL_START)!;
      const status = handlers.get(IPC_CHANNELS.TERMINAL_POOL_STATUS)!;

      // Launch 3 concurrent starts in the same tick while maxBackends=2.
      const p1 = start({}, { cols: 80, rows: 24 }) as Promise<TerminalPtyStartResult>;
      const p2 = start({}, { cols: 80, rows: 24 }) as Promise<TerminalPtyStartResult>;
      const p3 = start({}, { cols: 80, rows: 24 }) as Promise<TerminalPtyStartResult>;

      expect((status({}) as { activeCount: number }).activeCount).toBe(2);
      await expect(p3).rejects.toThrow(/terminal\.pool_limit_reached/);

      releaseFirstBackend();
      const [s1, s2] = await Promise.all([p1, p2]);
      expect(s1.sessionId).toBeTruthy();
      expect(s2.sessionId).toBeTruthy();
      expect((status({}) as { activeCount: number }).activeCount).toBe(2);

      // Free one slot, then fail with non-ready backend -> slot must NOT leak.
      handlers.get(IPC_CHANNELS.TERMINAL_CLOSE)!({}, { sessionId: s1.sessionId });
      expect((status({}) as { activeCount: number }).activeCount).toBe(1);

      failNextBackend = true;
      await expect(start({}, { cols: 80, rows: 24 })).rejects.toThrow(/terminal\.backend_unavailable/);
      expect((status({}) as { activeCount: number }).activeCount).toBe(1);

      // Subsequent ready start succeeds using the unreleased slot.
      failNextBackend = false;
      const s4 = (await start({}, { cols: 80, rows: 24 })) as TerminalPtyStartResult;
      expect(s4.sessionId).toBeTruthy();
      expect((status({}) as { activeCount: number }).activeCount).toBe(2);
    } finally {
      bridge.cleanup();
    }
  });

  it('distinguishes degraded pipe fallback from real PTY and handles spawn errors cleanly', async () => {
    const shellBackend =
      process.platform === 'win32'
        ? { name: 'cmd', label: 'Command Prompt', status: 'ready' as const, executable: 'cmd.exe' }
        : { name: 'sh', label: 'POSIX Shell', status: 'ready' as const, executable: '/bin/sh' };
    const bridge = registerTerminalPtyBridge({
      mainWindow: createMockWindow(),
      workspaceRoot: process.cwd(),
      getPoolLimits: () => ({ maxBackends: 2, idleMs: 60_000 }),
      getExecutionPreferences: () => ({
        terminalBackend: shellBackend.name,
        isolationMode: 'direct',
        persistentShell: false,
      }),
      resolveBackend: async () => shellBackend,
      probeExecutable: async () => undefined,
      ptyModule: null,
    });

    try {
      const start = handlers.get(IPC_CHANNELS.TERMINAL_START)!;
      const write = handlers.get(IPC_CHANNELS.TERMINAL_WRITE)!;
      const resize = handlers.get(IPC_CHANNELS.TERMINAL_RESIZE)!;
      const close = handlers.get(IPC_CHANNELS.TERMINAL_CLOSE)!;

      const started = (await start({}, { cols: 80, rows: 24 })) as TerminalPtyStartResult;
      expect(started.degraded).toBe(true);
      expect(started.transport).toBe('pipe');
      expect(started.degradedReason).toBe('node_pty_unavailable');
      expect(started.persistentShell).toEqual({
        enabled: false,
        supported: true,
        restored: false,
        mode: 'disabled',
      });

      const resizeOutcome = resize({}, { sessionId: started.sessionId, cols: 120, rows: 40 }) as TerminalPtyResizeResult;
      expect(resizeOutcome).toEqual({
        resized: false,
        degraded: true,
        transport: 'pipe',
        reason: 'pipe_transport_no_pty_resize',
      });

      handlers.get(IPC_CHANNELS.TERMINAL_ATTACH)!({}, { sessionId: started.sessionId });
      write({}, { sessionId: started.sessionId, data: 'echo PIPE_OK\r\n' });
      const deadline = Date.now() + 2000;
      let allText = '';
      while (Date.now() < deadline) {
        allText = sentMessages
          .filter((m) => m.channel === `zavorth:terminal:data:${started.sessionId}`)
          .map((m) => String(m.payload))
          .join('');
        if (allText.includes('PIPE_OK')) break;
        await new Promise((r) => setTimeout(r, 25));
      }
      expect(allText).toContain('PIPE_OK');
      close({}, { sessionId: started.sessionId });
    } finally {
      bridge.cleanup();
    }

    // Missing executable in pipe fallback rejects cleanly and frees lease without crashing.
    const failingBridge = registerTerminalPtyBridge({
      mainWindow: createMockWindow(),
      workspaceRoot: process.cwd(),
      getPoolLimits: () => ({ maxBackends: 1, idleMs: 60_000 }),
      getExecutionPreferences: () => ({
        terminalBackend: 'missing-bin',
        isolationMode: 'direct',
        persistentShell: false,
      }),
      resolveBackend: async () => ({
        name: 'missing-bin',
        label: 'Missing Binary',
        status: 'ready',
        executable: path.join(os.tmpdir(), `nonexistent-zavorth-shell-${Date.now()}.exe`),
      }),
      probeExecutable: async () => undefined,
      ptyModule: null,
    });

    try {
      const start = handlers.get(IPC_CHANNELS.TERMINAL_START)!;
      const status = handlers.get(IPC_CHANNELS.TERMINAL_POOL_STATUS)!;
      await expect(start({}, { cols: 80, rows: 24 })).rejects.toThrow();
      expect((status({}) as { activeCount: number }).activeCount).toBe(0);
    } finally {
      failingBridge.cleanup();
    }
  });

  it('restores real working-dir and env for persistentShell and reports unsupported isolation honestly', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-pshell-'));
    const subDir = path.join(tmpBase, 'nested-work');
    fs.mkdirSync(subDir, { recursive: true });
    const stateFile = path.join(tmpBase, 'persistent-shell.json');
    const fakePty = createFakePtyModule();
    let isolationMode: 'direct' | 'wsl' = 'direct';

    const bridge = registerTerminalPtyBridge({
      mainWindow: createMockWindow(),
      workspaceRoot: tmpBase,
      getPoolLimits: () => ({ maxBackends: 3, idleMs: 60_000 }),
      getExecutionPreferences: () => ({
        terminalBackend: 'powershell',
        isolationMode,
        persistentShell: true,
      }),
      resolveBackend: async () => ({ name: 'powershell', label: 'PowerShell', status: 'ready' }),
      probeExecutable: async () => process.execPath,
      ptyModule: fakePty.mod,
      persistentStatePath: stateFile,
    });

    try {
      const start = handlers.get(IPC_CHANNELS.TERMINAL_START)!;
      const close = handlers.get(IPC_CHANNELS.TERMINAL_CLOSE)!;

      const s1 = (await start(
        {},
        { cwd: tmpBase, cols: 80, rows: 24, env: { CUSTOM_ZAVORTH_VAR: 'persisted-value' } },
      )) as TerminalPtyStartResult;
      expect(s1.persistentShell).toEqual({
        enabled: true,
        supported: true,
        restored: false,
        mode: 'active',
        stateKey: path.resolve(tmpBase),
      });
      expect(fakePty.instances[0].env?.ZAVORTH_PERSISTENT_SHELL).toBeUndefined();

      // Simulate shell emitting OSC-7 working directory update before closing.
      const uriPath = subDir.replace(/\\/g, '/');
      const osc7 = uriPath.startsWith('/') ? `\x1b]7;file://${uriPath}\x07` : `\x1b]7;file:///${uriPath}\x07`;
      fakePty.instances[0].emitData(osc7);
      close({}, { sessionId: s1.sessionId });

      // Second session for the same workspace restores both nested cwd and custom env.
      const s2 = (await start({}, { cwd: tmpBase, cols: 80, rows: 24 })) as TerminalPtyStartResult;
      expect(s2.cwd).toBe(path.resolve(subDir));
      expect(s2.persistentShell).toEqual({
        enabled: true,
        supported: true,
        restored: true,
        mode: 'restored',
        stateKey: path.resolve(tmpBase),
      });
      expect(fakePty.instances[1].cwd).toBe(path.resolve(subDir));
      expect(fakePty.instances[1].env?.CUSTOM_ZAVORTH_VAR).toBe('persisted-value');
      close({}, { sessionId: s2.sessionId });

      // Isolation mode honestly reports unsupported_isolation.
      isolationMode = 'wsl';
      const s3 = (await start({}, { cwd: tmpBase, cols: 80, rows: 24 })) as TerminalPtyStartResult;
      expect(s3.persistentShell).toEqual({
        enabled: true,
        supported: false,
        restored: false,
        mode: 'unsupported_isolation',
      });
      close({}, { sessionId: s3.sessionId });
    } finally {
      bridge.cleanup();
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });
});
