import { BrowserWindow, screen as electronScreen, type BrowserWindowConstructorOptions } from 'electron';
import {
  calculateCompanionBounds,
  calculateResizedCompanionBounds,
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
  readonly createBrowserWindow?: (options: BrowserWindowConstructorOptions) => BrowserWindow;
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

export function createCompanionWindowController(
  deps: CompanionWindowControllerDeps,
): CompanionWindowController {
  const isMac = deps.isMac ?? process.platform === 'darwin';
  const screenDevice = deps.screen ?? electronScreen;
  const windowFactory = deps.createBrowserWindow ?? ((opts) => new BrowserWindow(opts));

  let window: BrowserWindow | null = null;
  let currentDimension: ScreenDimension = COMPANION_COLLAPSED_DIMENSIONS;

  const spawn = (): BrowserWindow => {
    if (window && !window.isDestroyed()) {
      return window;
    }

    const windowOptions = buildWindowOptions(isMac, deps.preloadPath, currentDimension);
    const win = windowFactory(windowOptions);

    configureWindowPlatformFlags(win, isMac);
    attachNavigationGuards(win);
    attachLifecycleListeners(win, () => {
      window = null;
    });

    if (deps.wireWindow) {
      deps.wireWindow(win);
    }

    loadInitialSurface(win, deps);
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
      const center = {
        x: currentBounds.x + Math.floor(currentBounds.width / 2),
        y: currentBounds.y + Math.floor(currentBounds.height / 2),
      };
      const display = screenDevice.getDisplayNearestPoint(center);
      const nextBounds = calculateResizedCompanionBounds({
        bounds: currentBounds,
        surfaceDim: currentDimension,
        workArea: display.workArea,
      });
      if (
        nextBounds.x === currentBounds.x &&
        nextBounds.y === currentBounds.y &&
        nextBounds.width === currentBounds.width &&
        nextBounds.height === currentBounds.height
      ) {
        return;
      }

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
      const win = window;
      if (!win || win.isDestroyed()) return;

      const send = () => {
        if (!win.isDestroyed()) {
          win.webContents.send(channel, payload);
        }
      };

      // A freshly spawned window is still loading its renderer. Queue the event
      // until the page exists, otherwise the first summon drops its context.
      if (win.webContents.isLoadingMainFrame()) {
        win.webContents.once('did-finish-load', send);
        return;
      }

      send();
    },
  };
}

export function buildWindowOptions(
  isMac: boolean,
  preloadPath: string | undefined,
  dimension: ScreenDimension,
): BrowserWindowConstructorOptions {
  const options: BrowserWindowConstructorOptions = {
    width: dimension.width,
    height: dimension.height,
    backgroundColor: '#00000000',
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

  if (isMac) {
    options.type = 'panel';
  }

  // No native window material (Windows acrylic / macOS vibrancy). Those fill
  // the whole window rectangle, including the transparent padding around the
  // floating card, so the user sees a gray halo instead of just the card. The
  // card's own glass CSS is the only visible surface.
  return options;
}

function configureWindowPlatformFlags(win: BrowserWindow, isMac: boolean): void {
  win.setAlwaysOnTop(true, isMac ? 'floating' : 'screen-saver');
  if (isMac && typeof win.setHiddenInMissionControl === 'function') {
    win.setHiddenInMissionControl(true);
  }
}

/**
 * The Companion renders local UI and talks to the main window through a
 * preload bridge. It has no reason to navigate anywhere: a renderer-initiated
 * navigation would load remote content into a window that carries that bridge.
 * Same-URL reloads stay allowed so a dev-server refresh still works.
 */
function attachNavigationGuards(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) {
      event.preventDefault();
    }
  });
}

function attachLifecycleListeners(win: BrowserWindow, onClosed: () => void): void {
  win.on('closed', onClosed);
}

function loadInitialSurface(win: BrowserWindow, deps: CompanionWindowControllerDeps): void {
  const query = 'surface=companion&surfaceId=surface-companion';
  if (deps.loadWindowUrl) {
    const base = deps.devServer
      ? `${deps.devServer.replace(/\/$/, '')}/?${query}`
      : deps.rendererIndex
        ? `${deps.rendererIndex()}?${query}`
        : 'about:blank';
    deps.loadWindowUrl(win, base, 'Companion Surface');
    return;
  }
  if (deps.devServer) {
    const devUrl = `${deps.devServer.replace(/\/$/, '')}/?${query}`;
    win.loadURL(devUrl).catch(() => {});
    return;
  }
  if (deps.rendererIndex) {
    win.loadFile(deps.rendererIndex(), { search: query }).catch(() => {});
  }
}
