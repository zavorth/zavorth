import { pathToFileURL } from 'node:url';
import { BrowserWindow, screen as electronScreen } from 'electron';
import {
  calculateCompanionBounds,
  COMPANION_COLLAPSED_DIMENSIONS,
  type ScreenDimension,
  type ScreenPoint,
  type ScreenRect,
} from './companion-position.js';

export interface DisplayLike {
  bounds: ScreenRect;
  workArea: ScreenRect;
}

export interface ScreenLike {
  getCursorScreenPoint(): ScreenPoint;
  getDisplayNearestPoint(point: ScreenPoint): DisplayLike;
}

export interface CompanionWindowControllerDeps {
  readonly isMac?: boolean;
  readonly isWindows?: boolean;
  readonly devServer?: string;
  readonly preloadPath?: string;
  readonly rendererIndex?: () => string;
  readonly screen?: ScreenLike;
  readonly log?: (message: string) => void;
  readonly loadWindowUrl?: (window: BrowserWindow, url: string, label: string) => void;
  readonly wireWindow?: (window: BrowserWindow) => void;
  readonly createBrowserWindow?: (options: Record<string, unknown>) => BrowserWindow;
}

export interface CompanionWindowController {
  showNearCursor(): void;
  showAtCoordinates(x: number, y: number): void;
  hide(): void;
  toggle(): void;
  setSize(dimension: ScreenDimension): void;
  getBounds(): ScreenRect | null;
  isVisible(): boolean;
  destroy(): void;
  getWindow(): BrowserWindow | null;
  sendEvent(channel: string, payload: unknown): void;
}

/**
 * Creates and manages the sovereign floating companion window.
 */
export function createCompanionWindowController(
  deps: CompanionWindowControllerDeps
): CompanionWindowController {
  const isMac = deps.isMac ?? process.platform === 'darwin';
  const isWindows = deps.isWindows ?? process.platform === 'win32';
  const screenDevice = deps.screen ?? electronScreen;
  const windowFactory = deps.createBrowserWindow ?? ((opts) => new BrowserWindow(opts));

  let window: BrowserWindow | null = null;
  let currentDimension: ScreenDimension = COMPANION_COLLAPSED_DIMENSIONS;

  const resolveTargetUrl = (): string => {
    if (deps.devServer) {
      const base = deps.devServer.endsWith('/') ? deps.devServer.slice(0, -1) : deps.devServer;
      return `${base}/?win=companion#/`;
    }
    if (deps.rendererIndex) {
      return `${pathToFileURL(deps.rendererIndex()).toString()}?win=companion#/`;
    }
    return 'about:blank';
  };

  const spawn = (): BrowserWindow => {
    if (window && !window.isDestroyed()) {
      return window;
    }

    const windowOptions = buildWindowOptions(isMac, isWindows, deps.preloadPath, currentDimension);
    const win = windowFactory(windowOptions);

    configureWindowPlatformFlags(win, isMac);
    attachLifecycleListeners(win, () => {
      window = null;
    });

    if (deps.wireWindow) {
      deps.wireWindow(win);
    }

    loadInitialUrl(win, resolveTargetUrl(), deps.loadWindowUrl);
    window = win;
    return win;
  };

  return {
    showNearCursor(): void {
      const win = spawn();
      const cursor = screenDevice.getCursorScreenPoint();
      const display = screenDevice.getDisplayNearestPoint(cursor);
      const bounds = calculateCompanionBounds({
        cursor,
        surfaceDim: currentDimension,
        workArea: display.workArea,
      });

      win.setBounds(bounds);
      win.show();
      win.focus();
    },

    showAtCoordinates(x: number, y: number): void {
      const win = spawn();
      const point = { x, y };
      const display = screenDevice.getDisplayNearestPoint(point);
      const bounds = calculateCompanionBounds({
        cursor: point,
        surfaceDim: currentDimension,
        workArea: display.workArea,
      });

      win.setBounds(bounds);
      win.show();
      win.focus();
    },

    hide(): void {
      if (window && !window.isDestroyed() && window.isVisible()) {
        window.hide();
      }
    },

    toggle(): void {
      if (window && !window.isDestroyed() && window.isVisible()) {
        window.hide();
      } else {
        this.showNearCursor();
      }
    },

    setSize(dimension: ScreenDimension): void {
      currentDimension = dimension;
      if (!window || window.isDestroyed()) return;

      const currentBounds = window.getBounds();
      const cursor = { x: currentBounds.x + Math.floor(currentBounds.width / 2), y: currentBounds.y };
      const display = screenDevice.getDisplayNearestPoint(cursor);
      const nextBounds = calculateCompanionBounds({
        cursor,
        surfaceDim: currentDimension,
        workArea: display.workArea,
      });

      window.setBounds(nextBounds);
    },

    getBounds(): ScreenRect | null {
      if (!window || window.isDestroyed()) return null;
      return window.getBounds();
    },

    isVisible(): boolean {
      return Boolean(window && !window.isDestroyed() && window.isVisible());
    },

    destroy(): void {
      if (window && !window.isDestroyed()) {
        window.destroy();
      }
      window = null;
    },

    getWindow(): BrowserWindow | null {
      return window && !window.isDestroyed() ? window : null;
    },

    sendEvent(channel: string, payload: unknown): void {
      if (window && !window.isDestroyed()) {
        window.webContents.send(channel, payload);
      }
    },
  };
}

function buildWindowOptions(
  isMac: boolean,
  isWindows: boolean,
  preloadPath: string | undefined,
  dimension: ScreenDimension
): Record<string, unknown> {
  const options: Record<string, unknown> = {
    width: dimension.width,
    height: dimension.height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    resizable: false,
    focusable: true,
    show: false,
    webPreferences: {
      backgroundThrottling: false,
      contextIsolation: true,
      devTools: true,
      nodeIntegration: false,
      sandbox: true,
      ...(preloadPath ? { preload: preloadPath } : {}),
    },
  };

  if (isWindows) {
    options.backgroundMaterial = 'acrylic';
  } else if (isMac) {
    options.vibrancy = 'under-window';
    options.type = 'panel';
  }

  return options;
}

function configureWindowPlatformFlags(win: BrowserWindow, isMac: boolean): void {
  win.setAlwaysOnTop(true, isMac ? 'floating' : 'screen-saver');
  if (isMac && typeof win.setHiddenInMissionControl === 'function') {
    win.setHiddenInMissionControl(true);
  }
}

function attachLifecycleListeners(win: BrowserWindow, onClosed: () => void): void {
  win.on('closed', onClosed);
}

function loadInitialUrl(
  win: BrowserWindow,
  targetUrl: string,
  customLoader?: (window: BrowserWindow, url: string, label: string) => void
): void {
  if (customLoader) {
    customLoader(win, targetUrl, 'Companion Surface');
  } else if (targetUrl !== 'about:blank') {
    win.loadURL(targetUrl).catch(() => {
      // Best effort load error handling.
    });
  }
}
