// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { IPC_CHANNELS, type OpenInTerminalRequest } from '../src/core/contracts/IpcContracts.js';
import { registerExternalTerminalBridge } from '../electron/bridge/ExternalTerminalBridge.js';

const tempDirs: string[] = [];
function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function fakeIpcMain() {
  const handlers = new Map<string, (event: unknown, payload: unknown) => unknown>();
  return {
    handlers,
    ipcMain: {
      handle: (channel: string, handler: (event: unknown, payload: unknown) => unknown) => {
        handlers.set(channel, handler);
      },
      removeHandler: (channel: string) => {
        handlers.delete(channel);
      },
    } as never,
  };
}

describe('external terminal bridge', () => {
  it('writes the launcher script and spawns the terminal detached', async () => {
    const userData = tempDir('zavorth-extterm-');
    const { handlers, ipcMain } = fakeIpcMain();
    const spawnDetached = vi.fn();
    const cleanup = registerExternalTerminalBridge({
      ipcMain,
      getUserDataDir: () => userData,
      getHomeDir: () => userData,
      zavorthHome: 'C:\\home\\.zavorth',
      resolveBackend: (args) => ({
        kind: 'cli',
        label: 'test cli',
        command: 'C:\\bin\\zavorth.exe',
        args,
        env: { ZAVORTH_HOME: 'C:\\home\\.zavorth' },
      }),
      findOnPath: (command) => (command === 'wt.exe' ? 'C:\\wt.exe' : null),
      spawnDetached,
    });

    const handler = handlers.get(IPC_CHANNELS.OPEN_IN_TERMINAL);
    const result = (await handler?.({}, {
      sessionId: 'sess-1',
      profile: 'work',
      cwd: userData,
    } satisfies OpenInTerminalRequest)) as { ok: boolean; error?: string };

    expect(result.ok).toBe(true);
    expect(spawnDetached).toHaveBeenCalledOnce();
    const [command, args] = spawnDetached.mock.calls[0] as unknown as [string, string[]];
    expect(command).toBe('C:\\wt.exe');
    const scriptPath = args[2] as string;
    expect(scriptPath).toContain('open-in-terminal');
    const script = fs.readFileSync(scriptPath, 'utf8');
    expect(script).toContain('zavorth.exe');
    expect(script).toContain('--resume');
    expect(script).toContain('sess-1');
    expect(script).toContain('--profile');

    cleanup();
    expect(handlers.has(IPC_CHANNELS.OPEN_IN_TERMINAL)).toBe(false);
  });

  it('answers honestly when no backend is installed', async () => {
    const userData = tempDir('zavorth-extterm-');
    const { handlers, ipcMain } = fakeIpcMain();
    const cleanup = registerExternalTerminalBridge({
      ipcMain,
      getUserDataDir: () => userData,
      getHomeDir: () => userData,
      zavorthHome: userData,
      resolveBackend: () => null,
      spawnDetached: vi.fn(),
    });
    const handler = handlers.get(IPC_CHANNELS.OPEN_IN_TERMINAL);
    await expect(handler?.({}, { sessionId: 's1' })).resolves.toEqual({
      ok: false,
      error: 'Backend runtime is not installed yet',
    });
    cleanup();
  });

  it('rejects an empty session id without touching the backend', async () => {
    const userData = tempDir('zavorth-extterm-');
    const { handlers, ipcMain } = fakeIpcMain();
    const resolveBackend = vi.fn(() => null);
    const cleanup = registerExternalTerminalBridge({
      ipcMain,
      getUserDataDir: () => userData,
      getHomeDir: () => userData,
      zavorthHome: userData,
      resolveBackend,
      spawnDetached: vi.fn(),
    });
    const handler = handlers.get(IPC_CHANNELS.OPEN_IN_TERMINAL);
    await expect(handler?.({}, { sessionId: '  ' })).resolves.toEqual({ ok: false, error: 'invalid-session-id' });
    expect(resolveBackend).not.toHaveBeenCalled();
    cleanup();
  });
});
