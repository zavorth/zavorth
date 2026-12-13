// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IpcMainInvokeEvent } from 'electron';
import {
  createBackendPoolManager,
  stopManagedPoolProcess,
  waitForManagedPoolProcessExit,
  type ManagedPoolProcess,
} from '../electron/bridge/BackendPoolManager.js';
import {
  ProfileBackendManager,
  profilePoolKey,
} from '../electron/bridge/gateway/ProfileBackendManager.js';
import type { DesktopGatewayProfile } from '../electron/bridge/gateway/DesktopProfileRegistry.js';
import { IPC_CHANNELS } from '../src/core/contracts/IpcContracts.js';
import { registerTerminalPtyBridge } from '../electron/bridge/TerminalPtyBridge.js';

const ipcHandlers = new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>();

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, fn: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown) => {
      ipcHandlers.set(channel, fn);
    }),
    removeHandler: vi.fn((channel: string) => {
      ipcHandlers.delete(channel);
    }),
  },
}));

describe('BackendPoolManager production wiring with real OS profile workers & TerminalPtyBridge', () => {
  const disposables: Array<() => Promise<void> | void> = [];
  let tempDir = '';

  beforeEach(() => {
    ipcHandlers.clear();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-pool-prod-'));
  });

  afterEach(async () => {
    while (disposables.length > 0) {
      await disposables.pop()?.();
    }
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore Windows temp handle cleanup race.
    }
  });

  it('spawns real profile workers, tracks remote descriptors, enforces foreground/background backoff, keeps alive, evicts LRU, and shares capacity with TerminalPtyBridge', async () => {
    const poolLogs: string[] = [];
    const pool = createBackendPoolManager<ManagedPoolProcess>({
      initialLimits: { maxBackends: 2, idleMs: 60_000 },
      keepaliveFreshMs: 800,
      slotWaitTimeoutMs: 120,
      stopChild: stopManagedPoolProcess,
      waitForExit: waitForManagedPoolProcessExit,
      onLog: (msg) => {
        poolLogs.push(msg);
      },
    });
    const manager = new ProfileBackendManager(pool);
    disposables.push(async () => {
      await manager.dispose();
      await pool.dispose();
    });

    const remoteProfile: DesktopGatewayProfile = {
      id: 'cloud-remote',
      label: 'Cloud Remote',
      kind: 'remote',
      url: 'wss://gateway.example.invalid:443/',
    };
    const remoteOutcome = await manager.ensureBackend(remoteProfile);
    expect(remoteOutcome.ok).toBe(true);
    expect(remoteOutcome.mode).toBe('remote-descriptor');
    // Remote descriptor never consumes local spawn slots or counts as spawned process.
    expect(pool.getStatus().activeSlots).toBe(0);
    expect(pool.getStatus().descriptorCount).toBe(1);
    expect(pool.getStatus().spawnedCount).toBe(0);

    // Spawn 1st background local profile backend (maxBackends=2 -> background limit is 1).
    const localAlpha: DesktopGatewayProfile = {
      id: 'alpha',
      label: 'Alpha Local',
      kind: 'local',
      managedLocal: true,
      url: 'ws://127.0.0.1:0/',
    };
    const resAlpha = await manager.ensureBackend(localAlpha, { priority: 'background' });
    expect(resAlpha.ok).toBe(true);
    expect(resAlpha.mode).toBe('local-process');
    expect(typeof resAlpha.pid).toBe('number');
    expect(resAlpha.url).toMatch(/^ws:\/\/127\.0\.0\.1:\d+\/$/);
    expect(pool.getStatus().activeSlots).toBe(1);
    expect(pool.getStatus().spawnedCount).toBe(1);

    // 2nd background request hits background limit (reserved foreground slot) and backs off!
    const localBgSat: DesktopGatewayProfile = {
      id: 'bg-sat',
      label: 'Background Saturated',
      kind: 'local',
      managedLocal: true,
      url: 'ws://127.0.0.1:0/',
    };
    const resBgSat1 = await manager.ensureBackend(localBgSat, {
      priority: 'background',
      timeoutMs: 40,
    });
    expect(resBgSat1.ok).toBe(false);
    expect(resBgSat1.errorCode).toBe('pool.slot_timeout');

    const resBgSat2 = await manager.ensureBackend(localBgSat, {
      priority: 'background',
      timeoutMs: 40,
    });
    expect(resBgSat2.ok).toBe(false);
    expect(resBgSat2.errorCode).toBe('pool.background_backoff');

    // Foreground request bypasses background cap and claims the reserved 2nd slot.
    const localBeta: DesktopGatewayProfile = {
      id: 'beta',
      label: 'Beta Foreground',
      kind: 'local',
      managedLocal: true,
      url: 'ws://127.0.0.1:0/',
    };
    const resBeta = await manager.ensureBackend(localBeta, { priority: 'foreground' });
    expect(resBeta.ok).toBe(true);
    expect(typeof resBeta.pid).toBe('number');
    expect(pool.getStatus().activeSlots).toBe(2);
    expect(pool.getStatus().spawnedCount).toBe(2);

    // TerminalPtyBridge shares the EXACT SAME BackendPoolManager capacity -> 3rd local slot fails fast!
    const ptyBridge = registerTerminalPtyBridge({
      mainWindow: {
        isDestroyed: () => false,
        webContents: { isDestroyed: () => false, send: () => undefined },
      } as never,
      workspaceRoot: tempDir,
      backendPool: pool,
      getPoolLimits: () => pool.getLimits(),
      getExecutionPreferences: () => ({
        terminalBackend: 'powershell',
        isolationMode: 'direct',
        persistentShell: false,
      }),
      resolveBackend: async () => ({ name: 'powershell', label: 'PowerShell', status: 'ready' }),
      probeExecutable: async () => undefined,
      ptyModule: {
        spawn: () => ({
          pid: 99999,
          write: () => undefined,
          resize: () => undefined,
          kill: () => undefined,
          onData: () => ({ dispose: () => undefined }),
          onExit: () => ({ dispose: () => undefined }),
        }),
      },
    });
    disposables.push(() => ptyBridge.cleanup());

    const startTerm = ipcHandlers.get(IPC_CHANNELS.TERMINAL_START)!;
    await expect(startTerm({} as IpcMainInvokeEvent, { cols: 80, rows: 24 })).rejects.toThrow(
      /terminal\.pool_limit_reached/,
    );

    // Let alpha go past keepaliveFreshMs (800ms) while touching beta to keep beta fresh.
    await new Promise((r) => setTimeout(r, 950));
    expect(pool.touch(profilePoolKey('beta', 'local'))).toBe(1);

    // Lower cap to 1 -> setLimits triggers LRU eviction of stale alpha OS process and spares fresh beta + remote descriptor!
    pool.setLimits({ maxBackends: 1, idleMs: 60_000 });
    await (pool.inFlightStop(profilePoolKey('alpha', 'local')) ?? Promise.resolve());
    expect(poolLogs.some((line) => line.includes(profilePoolKey('alpha', 'local')))).toBe(true);
    expect(pool.getEntry(profilePoolKey('alpha', 'local'))).toBeUndefined();
    expect(pool.getEntry(profilePoolKey('beta', 'local'))).toBeDefined();
    expect(pool.getEntry(profilePoolKey('cloud-remote', 'remote'))).toBeDefined();
    expect(pool.getStatus().activeSlots).toBe(1);

    // Stop beta -> activeSlots returns to 0 and TerminalPtyBridge can now start cleanly!
    await manager.stopProfile('beta');
    expect(pool.getStatus().activeSlots).toBe(0);
    const termRes = (await startTerm({} as IpcMainInvokeEvent, { cols: 80, rows: 24 })) as {
      sessionId: string;
    };
    expect(pool.getStatus().activeSlots).toBe(1);
    const closeTerm = ipcHandlers.get(IPC_CHANNELS.TERMINAL_CLOSE)!;
    closeTerm({} as IpcMainInvokeEvent, { sessionId: termRes.sessionId });
    expect(pool.getStatus().activeSlots).toBe(0);
  }, 30_000);
});
