// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

const screenMock = vi.hoisted(() => ({
  getCursorScreenPoint: () => ({ x: 1000, y: 500 }),
  getDisplayNearestPoint: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } }),
  getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } }),
}));

vi.mock('electron', () => ({
  app: { getAppPath: () => 'C:\\app' },
  BrowserWindow: class {},
  globalShortcut: { register: () => true, unregister: () => undefined, isRegistered: () => false },
  ipcMain: { handle: () => undefined, removeHandler: () => undefined, on: () => undefined },
  screen: screenMock,
}));

import { HUD_SNAP_ANCHOR_Y, clampHudOrigin, snapHudBounds, windowOriginForCursorAnchor } from '../electron/bridge/HudSnap.js';
import { resolveHudWindowing } from '../electron/bridge/HudWindowing.js';
import { createHudSnapShortcut, DEFAULT_HUD_SNAP_SHORTCUT } from '../electron/bridge/HudSnapShortcut.js';
import { applyHudElectronOverlay } from '../electron/bridge/HudOverlay.js';
import { promoteHudOnHyprland, resetHyprlandDispatchSyntax } from '../electron/bridge/HudHyprland.js';
import { SurfaceWindowManager } from '../electron/surfaces/SurfaceWindowManager.js';

afterEach(() => {
  resetHyprlandDispatchSyntax();
});

describe('hud snap geometry', () => {
  it('offsets the origin by the zoom-scaled anchor', () => {
    expect(windowOriginForCursorAnchor({ x: 1000, y: 500 }, { x: 160, y: HUD_SNAP_ANCHOR_Y }, 1)).toEqual({ x: 840, y: 452 });
    expect(windowOriginForCursorAnchor({ x: 1000, y: 500 }, { x: 160, y: 48 }, 2)).toEqual({ x: 680, y: 404 });
    expect(windowOriginForCursorAnchor({ x: 1000, y: 500 }, { x: 160, y: 48 }, 0)).toEqual({ x: 840, y: 452 });
  });

  it('clamps so a 40px sliver stays in the work area', () => {
    const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
    expect(clampHudOrigin({ x: 5000, y: -500 }, { width: 320, height: 120 }, workArea)).toEqual({ x: 1880, y: -80 });
    expect(snapHudBounds({ x: 1000, y: 500 }, { x: 160, y: 48 }, { width: 320, height: 120 }, 1, workArea)).toEqual({
      x: 840,
      y: 452,
    });
  });
});

describe('hud windowing profile', () => {
  it('places clients on win32/darwin/X11, never on native Wayland', () => {
    expect(resolveHudWindowing('win32', {}, []).clientPlacement).toBe(true);
    expect(resolveHudWindowing('darwin', {}, []).clientPlacement).toBe(true);
    expect(resolveHudWindowing('linux', { XDG_SESSION_TYPE: 'wayland' }, []).clientPlacement).toBe(false);
    expect(resolveHudWindowing('linux', {}, []).clientPlacement).toBe(true);
    expect(resolveHudWindowing('linux', { XDG_SESSION_TYPE: 'wayland' }, ['--ozone-platform=x11']).clientPlacement).toBe(true);
    expect(resolveHudWindowing('linux', { ELECTRON_OZONE_PLATFORM_HINT: 'wayland' }, []).backend).toBe('wayland');
  });
});

describe('hud snap shortcut controller', () => {
  function fakeGlobalShortcut(taken: string[] = []) {
    const registered = new Map<string, () => void>(taken.map((accelerator) => [accelerator, () => undefined]));
    return {
      registered,
      register: vi.fn((accelerator: string, callback: () => void) => {
        registered.set(accelerator, callback);
        return true;
      }),
      unregister: vi.fn((accelerator: string) => {
        registered.delete(accelerator);
      }),
      isRegistered: (accelerator: string) => registered.has(accelerator),
    };
  }

  it('registers once, releases prior on re-register, disposes idempotently', () => {
    const fake = fakeGlobalShortcut();
    const controller = createHudSnapShortcut(fake, () => undefined);
    expect(controller.register()).toBe(true);
    expect(fake.register).toHaveBeenCalledWith(DEFAULT_HUD_SNAP_SHORTCUT, expect.any(Function));
    expect(controller.register()).toBe(true);
    expect(fake.unregister).toHaveBeenCalledWith(DEFAULT_HUD_SNAP_SHORTCUT);
    controller.dispose();
    controller.dispose();
    expect(fake.registered.has(DEFAULT_HUD_SNAP_SHORTCUT)).toBe(false);
  });

  it('reports false when another app owns the chord', () => {
    const fake = fakeGlobalShortcut([DEFAULT_HUD_SNAP_SHORTCUT]);
    const controller = createHudSnapShortcut(fake, () => undefined);
    expect(controller.register()).toBe(false);
    expect(fake.register).not.toHaveBeenCalled();
  });
});

describe('hud electron overlay', () => {
  it('applies platform always-on-top levels (all-workspaces only on darwin)', () => {
    const calls: string[] = [];
    const win = {
      setAlwaysOnTop: (flag: boolean, level?: string) => calls.push(`alwaysOnTop:${flag}:${level}`),
      setVisibleOnAllWorkspaces: (visible: boolean) => calls.push(`allWorkspaces:${visible}`),
    };
    applyHudElectronOverlay(win, 'darwin');
    expect(calls).toEqual(['alwaysOnTop:true:floating', 'allWorkspaces:true']);
    calls.length = 0;
    applyHudElectronOverlay(win, 'win32');
    expect(calls).toEqual(['alwaysOnTop:true:screen-saver']);
  });
});

describe('hyprland promote', () => {
  const env = { HYPRLAND_INSTANCE_SIGNATURE: 'sig', XDG_RUNTIME_DIR: '/run/user/1000' };

  it('is an immediate no-op off Hyprland', async () => {
    const request = vi.fn(async () => 'ok');
    await expect(promoteHudOnHyprland({ title: 'Zavorth HUD', env: {}, request })).resolves.toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it('floats and pins by title with the legacy dialect', async () => {
    const commands: string[] = [];
    const request = vi.fn(async (_socket: string, command: string) => {
      commands.push(command);
      if (command === 'j/clients') {
        return JSON.stringify([{ address: 'abc', title: 'Zavorth HUD', floating: false, pinned: false }]);
      }
      return 'ok';
    });
    await expect(promoteHudOnHyprland({ title: 'Zavorth HUD', env, uid: 1000, request })).resolves.toBe(true);
    expect(commands).toEqual(['j/clients', 'dispatch setfloating address:0xabc', 'dispatch pin address:0xabc']);
  });

  it('falls back to the Lua dialect when legacy is rejected, then caches it', async () => {
    const commands: string[] = [];
    const request = vi.fn(async (_socket: string, command: string) => {
      commands.push(command);
      if (command === 'j/clients') {
        return JSON.stringify([{ address: 'abc', title: 'Zavorth HUD', floating: false, pinned: true }]);
      }
      return command.startsWith('dispatch setfloating') ? 'Invalid dispatcher' : 'ok';
    });
    await expect(promoteHudOnHyprland({ title: 'Zavorth HUD', env, uid: 1000, request })).resolves.toBe(true);
    expect(commands[1]).toContain('setfloating');
    expect(commands[2]).toContain('hl.dsp.window.float');
  });

  it('gives up after the attempt budget', async () => {
    const request = vi.fn(async (_socket: string, command: string) => (command === 'j/clients' ? '[]' : 'ok'));
    await expect(
      promoteHudOnHyprland({ title: 'Zavorth HUD', env, uid: 1000, request, attempts: 2, delayMs: 0 }),
    ).resolves.toBe(false);
    expect(request).toHaveBeenCalledTimes(2);
  });
});

describe('manager snapHudToPointer', () => {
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
      on: vi.fn(),
      once: vi.fn(),
      loadURL: vi.fn(async () => undefined),
      loadFile: vi.fn(async () => undefined),
      webContents: { id: 7, isDestroyed: () => false, send: vi.fn(), getZoomFactor: () => 1 },
    };
  }

  it('parks the HUD under the cursor with unchanged size', async () => {
    const win = fakeHudWindow();
    const manager = new SurfaceWindowManager({
      createWindow: () => win as never,
      isDev: true,
      devServerUrl: 'http://127.0.0.1:5174',
      preloadPath: 'preload.cjs',
      distHtmlPath: 'index.html',
      hudWindowing: () => ({ clientPlacement: true }) as never,
    });
    await manager.openSurface({ id: 'hud', type: 'hud', width: 320, height: 120 });
    expect(manager.snapHudToPointer()).toBe(true);
    expect(win.setBounds).toHaveBeenCalledWith({ x: 840, y: 452, width: 320, height: 120 });
  });

  it('is a no-op where the client cannot place windows', async () => {
    const win = fakeHudWindow();
    const manager = new SurfaceWindowManager({
      createWindow: () => win as never,
      isDev: true,
      devServerUrl: 'http://127.0.0.1:5174',
      preloadPath: 'preload.cjs',
      distHtmlPath: 'index.html',
      hudWindowing: () => ({ clientPlacement: false }) as never,
    });
    await manager.openSurface({ id: 'hud', type: 'hud', width: 320, height: 120 });
    expect(manager.snapHudToPointer()).toBe(false);
    expect(win.setBounds).not.toHaveBeenCalled();
  });
});
