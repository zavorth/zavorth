import { app, BrowserWindow, globalShortcut, screen, type Display } from 'electron';
import { pathToFileURL } from 'node:url';
import {
  computeClickThroughState,
  getCenteredIslandOverlayBounds,
  getExpandedDefaultIslandRect,
  getIdleCollapsedIslandRect,
  ISLAND_OVERLAY_METRICS,
  type IslandMode,
  type IslandRect,
  type IslandWindowBounds,
} from './island-geometry.js';
import { isValidAccelerator, describeHotkeyActions, readHotkeyOverrides, resolveHotkeyCombos, writeHotkeyOverrides, type IslandHotkeyAction, type IslandHotkeyOverrides, type IslandHotkeySetResult, type IslandHotkeysState } from './island-hotkeys.js';

export interface IslandControllerOptions {
  readonly devServerUrl?: string;
  readonly isDev: boolean;
  readonly isMac: boolean;
  readonly preloadPath: string;
  readonly distHtmlPath: string;
  readonly onDictateRequested?: () => void;
  readonly onDidFocusMain?: () => void;
}

export function createIslandWindowController(options: IslandControllerOptions) {
  let islandWindow: BrowserWindow | null = null;
  let currentMode: IslandMode = 'strip';
  let activeRect: IslandRect = getIdleCollapsedIslandRect();
  let lastWindowBounds: IslandWindowBounds = {
    x: 0,
    y: 0,
    width: ISLAND_OVERLAY_METRICS.WIDTH,
    height: ISLAND_OVERLAY_METRICS.HEIGHT,
  };
  let pointerInterval: NodeJS.Timeout | null = null;
  let isCurrentlyHovering = false;
  let hotkeyOverrides: IslandHotkeyOverrides = {};
  const registeredByAction: Partial<Record<IslandHotkeyAction, string[]>> = {};

  const syncAlwaysOnTop = () => {
    if (!islandWindow || islandWindow.isDestroyed()) return;
    if (options.isMac) {
      islandWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      islandWindow.setAlwaysOnTop(true, 'screen-saver');
    } else {
      islandWindow.setAlwaysOnTop(true, 'screen-saver');
    }
  };

  const getIslandUrl = () => {
    const query = 'surface=island&surfaceId=surface-island';
    if (options.isDev && options.devServerUrl) {
      return `${options.devServerUrl.replace(/\/$/, '')}/?${query}`;
    }
    return `${pathToFileURL(options.distHtmlPath).toString()}?${query}`;
  };

  const applyModeToWindow = (mode: IslandMode) => {
    currentMode = mode;
    if (!islandWindow || islandWindow.isDestroyed()) return;

    if (mode === 'panel' || mode === 'pinned') {
      activeRect = getExpandedDefaultIslandRect();
    } else {
      activeRect = getIdleCollapsedIslandRect();
    }

    islandWindow.setFocusable(mode === 'panel' || mode === 'pinned');
    if (mode === 'panel' || mode === 'pinned') {
      islandWindow.focus();
    }
    islandWindow.webContents.send('zavorth:island:mode', mode);
  };

  const toggleIslandPanel = () => {
    if (!islandWindow || islandWindow.isDestroyed()) {
      open();
    }
    if (currentMode === 'panel' || currentMode === 'pinned') {
      applyModeToWindow('strip');
    } else {
      applyModeToWindow('panel');
    }
  };

  const registerAction = (action: IslandHotkeyAction, handler: () => void) => {
    for (const oldCombo of registeredByAction[action] ?? []) {
      try {
        if (globalShortcut.isRegistered(oldCombo)) {
          globalShortcut.unregister(oldCombo);
        }
      } catch {}
    }

    const effective = resolveHotkeyCombos(action, hotkeyOverrides);
    const activeCombos: string[] = [];
    for (const combo of effective) {
      try {
        if (!globalShortcut.isRegistered(combo) && globalShortcut.register(combo, handler)) {
          activeCombos.push(combo);
          if (hotkeyOverrides[action]) break;
        }
      } catch {}
    }
    registeredByAction[action] = activeCombos;
  };

  const registerAllShortcuts = () => {
    registerAction('island.toggle', toggleIslandPanel);
    registerAction('island.dictate', () => {
      if (!islandWindow || islandWindow.isDestroyed()) open();
      options.onDictateRequested?.();
    });
  };

  const ensurePointerMonitor = () => {
    if (pointerInterval) return;
    pointerInterval = setInterval(() => {
      if (!islandWindow || islandWindow.isDestroyed()) return;
      try {
        const cursor = screen.getCursorScreenPoint();
        const result = computeClickThroughState(cursor.x, cursor.y, lastWindowBounds, activeRect);
        if (result.forward) {
          islandWindow.setIgnoreMouseEvents(true, { forward: true });
        } else {
          islandWindow.setIgnoreMouseEvents(false);
        }
        if (result.hitTest !== isCurrentlyHovering) {
          isCurrentlyHovering = result.hitTest;
          islandWindow.webContents.send('zavorth:island:hover', isCurrentlyHovering);
        }
      } catch {}
    }, 50);
  };

  const ensureVisibleOnDisplay = (display: Display) => {
    if (!islandWindow || islandWindow.isDestroyed()) return;
    lastWindowBounds = getCenteredIslandOverlayBounds(display.bounds);
    islandWindow.setBounds(lastWindowBounds);
    syncAlwaysOnTop();
  };

  const open = () => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.showInactive();
      return;
    }

    const primaryDisplay = screen.getPrimaryDisplay();
    lastWindowBounds = getCenteredIslandOverlayBounds(primaryDisplay.bounds);

    islandWindow = new BrowserWindow({
      ...lastWindowBounds,
      backgroundColor: '#00000000',
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      hasShadow: false,
      focusable: false,
      show: false,
      type: options.isMac ? 'panel' : undefined,
      webPreferences: {
        backgroundThrottling: false,
        preload: options.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
      },
    });

    islandWindow.setIgnoreMouseEvents(true, { forward: true });
    syncAlwaysOnTop();
    ensurePointerMonitor();

    hotkeyOverrides = readHotkeyOverrides(app.getPath('userData'));
    registerAllShortcuts();

    let revealed = false;
    const reveal = () => {
      if (revealed || !islandWindow || islandWindow.isDestroyed()) return;
      revealed = true;
      islandWindow.showInactive();
      syncAlwaysOnTop();
    };

    islandWindow.once('ready-to-show', reveal);
    const fallbackRevealTimer = setTimeout(reveal, 500);

    islandWindow.on('closed', () => {
      clearTimeout(fallbackRevealTimer);
      islandWindow = null;
      if (pointerInterval) {
        clearInterval(pointerInterval);
        pointerInterval = null;
      }
    });

    if (options.isDev && options.devServerUrl) {
      void islandWindow.loadURL(getIslandUrl());
    } else {
      void islandWindow.loadFile(options.distHtmlPath, {
        search: 'surface=island&surfaceId=surface-island',
      });
    }
  };

  const destroy = () => {
    if (pointerInterval) {
      clearInterval(pointerInterval);
      pointerInterval = null;
    }
    for (const combos of Object.values(registeredByAction)) {
      for (const combo of combos ?? []) {
        try {
          if (globalShortcut.isRegistered(combo)) {
            globalShortcut.unregister(combo);
          }
        } catch {}
      }
    }
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.close();
    }
    islandWindow = null;
  };

  return {
    open,
    destroy,
    ensureVisibleOnDisplay,
    getWindow: () => islandWindow,
    getMode: () => currentMode,
    setMode: applyModeToWindow,
    updateIslandRect: (rect: IslandRect) => {
      activeRect = rect;
    },
    getHotkeyState: (): IslandHotkeysState => {
      return describeHotkeyActions(hotkeyOverrides, registeredByAction);
    },
    setHotkeyOverride: (action: string, accelerator: string | null): IslandHotkeySetResult => {
      if (action !== 'island.toggle' && action !== 'island.dictate') {
        return { ok: false, error: 'unknown_action' };
      }
      if (
        accelerator !== null &&
        (typeof accelerator !== 'string' || !isValidAccelerator(accelerator))
      ) {
        return { ok: false, error: 'invalid_accelerator' };
      }
      const nextOverrides: IslandHotkeyOverrides = { ...hotkeyOverrides };
      if (accelerator === null) {
        delete nextOverrides[action];
      } else {
        nextOverrides[action] = accelerator;
      }
      hotkeyOverrides = writeHotkeyOverrides(app.getPath('userData'), nextOverrides);
      registerAllShortcuts();
      const currentState = describeHotkeyActions(hotkeyOverrides, registeredByAction).actions.find(
        (item) => item.action === action,
      );
      return {
        ok: (currentState?.registered.length ?? 0) > 0,
        error: (currentState?.registered.length ?? 0) > 0 ? undefined : 'registration_failed',
        effective: currentState?.effective,
        registered: currentState?.registered,
        taken: currentState?.taken,
      };
    },
  };
}
