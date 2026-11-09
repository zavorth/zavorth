import { describe, expect, it, vi } from 'vitest';
import type { BrowserWindow } from 'electron';
import {
  createCompanionWindowController,
  type ScreenLike,
} from './companion-window';

function createMockBrowserWindow(options: Record<string, unknown> = {}) {
  let visible = false;
  let destroyed = false;
  let bounds = {
    x: Number(options.x ?? 0),
    y: Number(options.y ?? 0),
    width: Number(options.width ?? 680),
    height: Number(options.height ?? 84),
  };
  const listeners: Record<string, Array<() => void>> = {};

  const win = {
    options,
    show: vi.fn(() => {
      visible = true;
    }),
    hide: vi.fn(() => {
      visible = false;
    }),
    focus: vi.fn(),
    isVisible: vi.fn(() => visible && !destroyed),
    isDestroyed: vi.fn(() => destroyed),
    setBounds: vi.fn((next: { x: number; y: number; width: number; height: number }) => {
      bounds = { ...next };
    }),
    getBounds: vi.fn(() => ({ ...bounds })),
    setAlwaysOnTop: vi.fn(),
    setHiddenInMissionControl: vi.fn(),
    destroy: vi.fn(() => {
      destroyed = true;
      visible = false;
      const closedCbs = listeners.closed ?? [];
      for (const cb of closedCbs) cb();
    }),
    on: vi.fn((event: string, cb: () => void) => {
      listeners[event] = listeners[event] ?? [];
      listeners[event].push(cb);
      return win;
    }),
    loadURL: vi.fn().mockResolvedValue(undefined),
    webContents: {
      send: vi.fn(),
    },
  } as unknown as BrowserWindow;

  return { win, getVisible: () => visible, getBounds: () => bounds };
}

function createMockScreen(): ScreenLike {
  return {
    getCursorScreenPoint: vi.fn(() => ({ x: 500, y: 300 })),
    getDisplayNearestPoint: vi.fn(() => ({
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    })),
  };
}

describe('companion-window', () => {
  it('creates BrowserWindow with frameless, transparent and acrylic options on Windows', () => {
    let capturedOptions: Record<string, unknown> | null = null;
    const { win } = createMockBrowserWindow();
    const screen = createMockScreen();

    const controller = createCompanionWindowController({
      isWindows: true,
      isMac: false,
      screen,
      createBrowserWindow: (opts) => {
        capturedOptions = opts;
        return win;
      },
    });

    controller.showNearCursor();

    expect(capturedOptions).toBeDefined();
    expect(capturedOptions?.frame).toBe(false);
    expect(capturedOptions?.transparent).toBe(true);
    expect(capturedOptions?.skipTaskbar).toBe(true);
    expect(capturedOptions?.backgroundMaterial).toBe('acrylic');
  });

  it('configures vibrancy and panel type on macOS', () => {
    let capturedOptions: Record<string, unknown> | null = null;
    const { win } = createMockBrowserWindow();
    const screen = createMockScreen();

    const controller = createCompanionWindowController({
      isWindows: false,
      isMac: true,
      screen,
      createBrowserWindow: (opts) => {
        capturedOptions = opts;
        return win;
      },
    });

    controller.showNearCursor();

    expect(capturedOptions?.vibrancy).toBe('under-window');
    expect(capturedOptions?.type).toBe('panel');
    expect(win.setAlwaysOnTop).toHaveBeenCalledWith(true, 'floating');
    expect(win.setHiddenInMissionControl).toHaveBeenCalledWith(true);
  });

  it('positions window near cursor and shows it when showNearCursor is called', () => {
    const { win } = createMockBrowserWindow();
    const screen = createMockScreen();
    const controller = createCompanionWindowController({
      screen,
      createBrowserWindow: () => win,
    });

    controller.showNearCursor();

    expect(win.setBounds).toHaveBeenCalledWith({
      x: 500 - 340, // 160
      y: 300 + 16, // 316
      width: 680,
      height: 84,
    });
    expect(win.show).toHaveBeenCalled();
    expect(win.focus).toHaveBeenCalled();
    expect(controller.isVisible()).toBe(true);
  });

  it('positions window at specific coordinates when showAtCoordinates is called', () => {
    const { win } = createMockBrowserWindow();
    const screen = createMockScreen();
    const controller = createCompanionWindowController({
      screen,
      createBrowserWindow: () => win,
    });

    controller.showAtCoordinates(800, 400);

    expect(win.setBounds).toHaveBeenCalledWith({
      x: 800 - 340, // 460
      y: 400 + 16, // 416
      width: 680,
      height: 84,
    });
    expect(win.show).toHaveBeenCalled();
  });

  it('toggles visibility cleanly', () => {
    const { win } = createMockBrowserWindow();
    const screen = createMockScreen();
    const controller = createCompanionWindowController({
      screen,
      createBrowserWindow: () => win,
    });

    expect(controller.isVisible()).toBe(false);

    controller.toggle();
    expect(win.show).toHaveBeenCalled();
    expect(controller.isVisible()).toBe(true);

    controller.toggle();
    expect(win.hide).toHaveBeenCalled();
    expect(controller.isVisible()).toBe(false);
  });

  it('resizes window dynamically and clamps within display', () => {
    const { win } = createMockBrowserWindow();
    const screen = createMockScreen();
    const controller = createCompanionWindowController({
      screen,
      createBrowserWindow: () => win,
    });

    controller.showNearCursor();
    controller.setSize({ width: 680, height: 520 });

    expect(win.setBounds).toHaveBeenCalledWith(
      expect.objectContaining({
        width: 680,
        height: 520,
      })
    );
  });

  it('dispatches IPC events to renderer webContents', () => {
    const { win } = createMockBrowserWindow();
    const screen = createMockScreen();
    const controller = createCompanionWindowController({
      screen,
      createBrowserWindow: () => win,
    });

    controller.showNearCursor();
    controller.sendEvent('zavorth:companion:state', { phase: 'agent_thinking' });

    expect(win.webContents.send).toHaveBeenCalledWith('zavorth:companion:state', {
      phase: 'agent_thinking',
    });
  });

  it('destroys window and cleans state on destroy', () => {
    const { win } = createMockBrowserWindow();
    const screen = createMockScreen();
    const controller = createCompanionWindowController({
      screen,
      createBrowserWindow: () => win,
    });

    controller.showNearCursor();
    expect(controller.getWindow()).toBe(win);

    controller.destroy();
    expect(win.destroy).toHaveBeenCalled();
    expect(controller.getWindow()).toBeNull();
    expect(controller.isVisible()).toBe(false);
  });
});
