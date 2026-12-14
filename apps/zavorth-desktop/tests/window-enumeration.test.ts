// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { enumerateWindows, resolveOutsideAsar } from '../electron/bridge/WindowEnumeration.js';
import { SurfaceWindowManager, HUD_DIMMED_OPACITY } from '../electron/surfaces/SurfaceWindowManager.js';

describe('enumerateWindows', () => {
  it('maps raw get-windows rows to the HUD shape', async () => {
    const windows = await enumerateWindows({
      getAppPath: () => 'C:\\app',
      platform: 'win32',
      loadModule: async () => ({
        openWindows: async () => [
          {
            id: 1,
            title: 'Game',
            owner: { name: 'game.exe', processId: 42 },
            bounds: { x: 0, y: 0, width: 1920, height: 1080 },
          },
          { id: 2, owner: { name: 'chrome.exe', processId: 7 }, bounds: { x: 10, y: 10, width: 800, height: 600 } },
        ],
      }),
    });
    expect(windows).toEqual([
      { appName: 'game.exe', pid: 42, bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
      { appName: 'chrome.exe', pid: 7, bounds: { x: 10, y: 10, width: 800, height: 600 } },
    ]);
  });

  it('reverses the Linux order to front-to-back', async () => {
    const windows = await enumerateWindows({
      getAppPath: () => '/app',
      platform: 'linux',
      loadModule: async () => ({
        openWindows: async () => [
          { owner: { name: 'bottom' }, bounds: { x: 0, y: 0, width: 1, height: 1 } },
          { owner: { name: 'top' }, bounds: { x: 0, y: 0, width: 2, height: 2 } },
        ],
      }),
    });
    expect(windows.map((w) => w.appName)).toEqual(['top', 'bottom']);
  });

  it('names the failure when the enumerator throws or answers non-list', async () => {
    await expect(
      enumerateWindows({
        getAppPath: () => 'C:\\app',
        loadModule: async () => ({
          openWindows: async () => {
            throw new Error('helper crashed');
          },
        }),
      }),
    ).rejects.toThrow('the window enumerator failed: helper crashed');

    await expect(
      enumerateWindows({
        getAppPath: () => 'C:\\app',
        loadModule: async () => ({ openWindows: async () => undefined }),
      }),
    ).rejects.toThrow('returned no window list');
  });

  it('redirects asar paths outside the archive', () => {
    expect(resolveOutsideAsar('C:\\app\\app.asar\\node_modules\\get-windows\\index.js')).toBe(
      'C:\\app\\app.asar.unpacked\\node_modules\\get-windows\\index.js',
    );
    expect(resolveOutsideAsar('/app/node_modules/get-windows/index.js')).toBe(
      '/app/node_modules/get-windows/index.js',
    );
  });
});

describe('SurfaceWindowManager HUD dimming', () => {
  function fakeWindow() {
    const listeners = new Map<string, Array<(...args: never[]) => void>>();
    return {
      setOpacity: vi.fn(),
      isDestroyed: () => false,
      isAlwaysOnTop: () => true,
      isVisible: () => true,
      getBounds: () => ({ x: 0, y: 0, width: 320, height: 120 }),
      show: vi.fn(),
      hide: vi.fn(),
      close: vi.fn(),
      destroy: vi.fn(),
      focus: vi.fn(),
      setBounds: vi.fn(),
      setAlwaysOnTop: vi.fn(),
      on: (event: string, listener: (...args: never[]) => void) => {
        listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      },
      once: (event: string, listener: (...args: never[]) => void) => {
        listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      },
      loadURL: vi.fn(async () => undefined),
      loadFile: vi.fn(async () => undefined),
      getWindowBounds: () => ({ x: 0, y: 0, width: 320, height: 120 }),
      webContents: { id: 1, isDestroyed: () => false, send: vi.fn() },
    };
  }

  it('dims only hud surfaces and restores opacity', async () => {
    const hudWin = fakeWindow();
    const otherWin = fakeWindow();
    const created = [hudWin, otherWin];
    let index = 0;
    const manager = new SurfaceWindowManager({
      createWindow: () => created[index++] as never,
      isDev: true,
      devServerUrl: 'http://127.0.0.1:5174',
      preloadPath: 'preload.cjs',
      distHtmlPath: 'index.html',
    });

    await manager.openSurface({ id: 'hud', type: 'hud', width: 320, height: 120 });
    await manager.openSurface({ id: 'panel', type: 'companion', width: 320, height: 120 });

    manager.setHudDimmed(true);
    expect(hudWin.setOpacity).toHaveBeenCalledWith(HUD_DIMMED_OPACITY);
    expect(otherWin.setOpacity).not.toHaveBeenCalled();

    manager.setHudDimmed(false);
    expect(hudWin.setOpacity).toHaveBeenLastCalledWith(1);
  });
});
