// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

const screenMock = vi.hoisted(() => ({
  getCursorScreenPoint: () => ({ x: 640, y: 300 }),
  getDisplayNearestPoint: () => ({
    bounds: { x: 0, y: 0, width: 1280, height: 720 },
    workArea: { x: 0, y: 0, width: 1280, height: 720 },
  }),
  getPrimaryDisplay: () => ({
    bounds: { x: 0, y: 0, width: 1280, height: 720 },
    workArea: { x: 0, y: 0, width: 1280, height: 720 },
  }),
}));

vi.mock('electron', () => ({
  app: { getAppPath: () => 'C:\\app' },
  BrowserWindow: class {},
  globalShortcut: {
    register: () => true,
    unregister: () => undefined,
    isRegistered: () => false,
  },
  ipcMain: {
    handle: () => undefined,
    removeHandler: () => undefined,
    on: () => undefined,
  },
  screen: screenMock,
}));

import { canPlaceHudWindow, placeHudNearPointer } from '../electron/surfaces/hud-placement.js';
import { HUD_SURFACE_TITLE, SurfaceWindowManager } from '../electron/surfaces/SurfaceWindowManager.js';

describe('placeHudNearPointer', () => {
  const size = { width: 320, height: 120 };
  const workArea = { x: 0, y: 0, width: 1280, height: 720 };

  it('centers the HUD horizontally and parks it just below the pointer', () => {
    expect(placeHudNearPointer({ pointer: { x: 640, y: 300 }, size, workArea })).toEqual({
      x: 480,
      y: 308,
    });
    expect(
      placeHudNearPointer({ pointer: { x: 640, y: 300 }, size, workArea, pointerGap: 0 }),
    ).toEqual({ x: 480, y: 300 });
  });

  it('keeps the whole window inside the work area at every edge', () => {
    expect(placeHudNearPointer({ pointer: { x: 10, y: 2 }, size, workArea })).toEqual({
      x: 0,
      y: 10,
    });
    expect(placeHudNearPointer({ pointer: { x: 1270, y: 715 }, size, workArea })).toEqual({
      x: 960,
      y: 600,
    });
  });

  it('anchors a window larger than the work area at its top-left', () => {
    expect(
      placeHudNearPointer({
        pointer: { x: 600, y: 400 },
        size: { width: 2000, height: 900 },
        workArea,
      }),
    ).toEqual({ x: 0, y: 0 });
  });
});

describe('canPlaceHudWindow', () => {
  it('places windows on desktop platforms and X11', () => {
    expect(canPlaceHudWindow('win32', {})).toBe(true);
    expect(canPlaceHudWindow('darwin', {})).toBe(true);
    expect(canPlaceHudWindow('linux', {})).toBe(true);
    expect(canPlaceHudWindow('linux', { XDG_SESSION_TYPE: 'x11' })).toBe(true);
    expect(canPlaceHudWindow('linux', { WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' })).toBe(true);
  });

  it('reports placement unavailable on native Wayland', () => {
    expect(canPlaceHudWindow('linux', { XDG_SESSION_TYPE: 'wayland' })).toBe(false);
    expect(canPlaceHudWindow('linux', { WAYLAND_DISPLAY: 'wayland-0' })).toBe(false);
  });
});

describe('SurfaceWindowManager HUD placement', () => {
  function fakeHudWindow() {
    return {
      setBounds: vi.fn(),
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
      setAlwaysOnTop: vi.fn(),
      setVisibleOnAllWorkspaces: vi.fn(),
      on: vi.fn(),
      once: vi.fn(),
      loadURL: vi.fn(async () => undefined),
      loadFile: vi.fn(async () => undefined),
      webContents: { id: 7, isDestroyed: () => false, send: vi.fn() },
    };
  }

  function createManager(win: ReturnType<typeof fakeHudWindow>, canPlaceHud: () => boolean) {
    const createdOptions: Electron.BrowserWindowConstructorOptions[] = [];

    const manager = new SurfaceWindowManager({
      canPlaceHud,
      createWindow: (options) => {
        createdOptions.push(options);
        return win as never;
      },
      isDev: true,
      devServerUrl: 'http://127.0.0.1:5174',
      preloadPath: 'preload.cjs',
      distHtmlPath: 'index.html',
    });

    return { manager, createdOptions };
  }

  it('parks a live HUD near the pointer without changing its size', async () => {
    const win = fakeHudWindow();
    const { manager, createdOptions } = createManager(win, () => true);

    await manager.openSurface({ id: 'hud', type: 'hud', width: 320, height: 120 });

    expect(createdOptions[0]?.title).toBe(HUD_SURFACE_TITLE);
    expect(win.setAlwaysOnTop).toHaveBeenCalledWith(
      true,
      process.platform === 'darwin' ? 'floating' : 'screen-saver',
    );
    expect(manager.snapHudToPointer()).toBe(true);
    expect(win.setBounds).toHaveBeenCalledWith({ x: 480, y: 308, width: 320, height: 120 });
  });

  it('is a no-op when no HUD is live', () => {
    const win = fakeHudWindow();
    const { manager } = createManager(win, () => true);

    expect(manager.snapHudToPointer()).toBe(false);
    expect(win.setBounds).not.toHaveBeenCalled();
  });

  it('is a no-op where the compositor owns window coordinates', async () => {
    const win = fakeHudWindow();
    const { manager } = createManager(win, () => false);

    await manager.openSurface({ id: 'hud', type: 'hud', width: 320, height: 120 });

    expect(manager.snapHudToPointer()).toBe(false);
    expect(win.setBounds).not.toHaveBeenCalled();
  });
});
