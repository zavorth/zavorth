import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { IPC_CHANNELS } from '../src/core/contracts/IpcContracts';

const native = vi.hoisted(() => ({
  handlers: new Map<string, (event: IpcMainInvokeEvent, payload?: unknown) => unknown>(),
  showOpenDialog: vi.fn(),
  openExternal: vi.fn(),
}));

vi.mock('electron', () => ({
  dialog: { showOpenDialog: native.showOpenDialog },
  shell: { openExternal: native.openExternal },
  ipcMain: {
    handle: (channel: string, handler: (event: IpcMainInvokeEvent, payload?: unknown) => unknown) => {
      native.handlers.set(channel, handler);
    },
    removeHandler: (channel: string) => native.handlers.delete(channel),
  },
}));

import {
  handleExternalWindowOpen,
  registerSystemFileBridge,
} from '../electron/bridge/SystemFileBridge';

const mainWindow = {} as BrowserWindow;
let cleanup: (() => void) | null = null;

async function invoke<T>(channel: string, payload?: unknown): Promise<T> {
  const handler = native.handlers.get(channel);
  if (!handler) throw new Error(`Missing native handler: ${channel}`);
  return await handler({} as IpcMainInvokeEvent, payload) as T;
}

beforeEach(() => {
  native.handlers.clear();
  native.showOpenDialog.mockReset();
  native.openExternal.mockReset();
  cleanup = registerSystemFileBridge(mainWindow);
});

afterEach(() => {
  cleanup?.();
  cleanup = null;
  native.handlers.clear();
});

describe('Native file selection and external opening', () => {
  it('uses a multi-file native dialog and returns authoritative paths and basename metadata', async () => {
    native.showOpenDialog.mockResolvedValue({
      canceled: false,
      filePaths: ['C:\\workspace\\notes.md', 'C:\\workspace\\src\\agent.ts'],
    });

    await expect(invoke(IPC_CHANNELS.FILES_OPEN_DIALOG, { title: 'Attach files' })).resolves.toEqual({
      status: 'selected',
      files: [
        { path: 'C:\\workspace\\notes.md', name: 'notes.md' },
        { path: 'C:\\workspace\\src\\agent.ts', name: 'agent.ts' },
      ],
    });
    expect(native.showOpenDialog).toHaveBeenCalledExactlyOnceWith(mainWindow, {
      title: 'Attach files',
      properties: ['openFile', 'multiSelections'],
    });
  });

  it('distinguishes dialog cancellation from a native picker failure', async () => {
    native.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] });
    await expect(invoke(IPC_CHANNELS.FILES_OPEN_DIALOG)).resolves.toEqual({ status: 'canceled' });

    native.showOpenDialog.mockRejectedValueOnce(new Error('dialog unavailable'));
    await expect(invoke(IPC_CHANNELS.FILES_OPEN_DIALOG)).resolves.toEqual({
      status: 'error',
      error: 'file_dialog_failed',
    });
  });

  it('opens validated HTTP and HTTPS URLs through the operating system', async () => {
    native.openExternal.mockResolvedValue(undefined);

    await expect(invoke(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL, { url: 'https://example.com/docs' }))
      .resolves.toEqual({ ok: true });
    await expect(invoke(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL, { url: 'http://127.0.0.1:4173/result' }))
      .resolves.toEqual({ ok: true });
    expect(native.openExternal).toHaveBeenNthCalledWith(1, 'https://example.com/docs');
    expect(native.openExternal).toHaveBeenNthCalledWith(2, 'http://127.0.0.1:4173/result');
  });

  it('denies renderer windows and applies the same external URL policy', () => {
    native.openExternal.mockResolvedValue(undefined);

    expect(handleExternalWindowOpen({ url: 'https://example.com/docs' })).toEqual({ action: 'deny' });
    expect(native.openExternal).toHaveBeenCalledExactlyOnceWith('https://example.com/docs');

    native.openExternal.mockClear();
    for (const url of [
      'file:///C:/secret.txt',
      'javascript:alert(1)',
      'https://user:password@example.com/result',
    ]) {
      expect(handleExternalWindowOpen({ url })).toEqual({ action: 'deny' });
    }
    expect(native.openExternal).not.toHaveBeenCalled();
  });

  it('rejects malformed, credentialed, and non-web URLs without invoking the shell', async () => {
    for (const url of [
      'not a URL',
      'javascript:alert(1)',
      'file:///C:/secret.txt',
      'https://user:password@example.com/result',
    ]) {
      await expect(invoke(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL, { url })).resolves.toEqual({
        ok: false,
        error: 'invalid_url',
      });
    }
    expect(native.openExternal).not.toHaveBeenCalled();
  });

  it('structures operating-system failures and unregisters both capabilities on cleanup', async () => {
    native.openExternal.mockRejectedValue(new Error('No registered browser'));
    await expect(invoke(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL, { url: 'https://example.com' })).resolves.toEqual({
      ok: false,
      error: 'open_failed',
    });

    cleanup?.();
    cleanup = null;
    expect(native.handlers.has(IPC_CHANNELS.FILES_OPEN_DIALOG)).toBe(false);
    expect(native.handlers.has(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL)).toBe(false);
  });
});
