import { BrowserWindow, screen } from 'electron';
import {
  normalizeWakeIndicatorState,
  selectWakeIndicatorDisplay,
  WAKE_INDICATOR_FADE_MS,
  type WakeIndicatorState,
  wakeIndicatorWindowBounds,
} from './wake-indicator.js';

export interface WakeIndicatorWindowOptions {
  readonly devServerUrl?: string;
  readonly isDev: boolean;
  readonly isMac: boolean;
  readonly preloadPath: string;
  readonly distHtmlPath: string;
  readonly log?: (message: string) => void;
  readonly wireWindow?: (window: BrowserWindow) => void;
}

export function createWakeIndicatorWindowController({
  devServerUrl,
  isDev,
  isMac,
  preloadPath,
  distHtmlPath,
  log,
  wireWindow,
}: WakeIndicatorWindowOptions) {
  let hideTimer: NodeJS.Timeout | null = null;
  let state: WakeIndicatorState = 'hidden';
  let window: BrowserWindow | null = null;

  const selectedDisplay = () =>
    selectWakeIndicatorDisplay(screen.getAllDisplays(), screen.getPrimaryDisplay());

  const reposition = () => {
    if (!window || window.isDestroyed()) return;
    window.setBounds(wakeIndicatorWindowBounds(selectedDisplay()));
  };

  const sendState = () => {
    if (!window || window.isDestroyed()) return;
    window.webContents.send('zavorth:wake-indicator:state', state);
  };

  const spawn = () => {
    const next = new BrowserWindow({
      ...wakeIndicatorWindowBounds(selectedDisplay()),
      alwaysOnTop: true,
      backgroundColor: '#00000000',
      focusable: false,
      frame: false,
      fullscreenable: false,
      hasShadow: false,
      hiddenInMissionControl: true,
      maximizable: false,
      minimizable: false,
      movable: false,
      resizable: false,
      show: false,
      skipTaskbar: !isMac,
      transparent: true,
      type: isMac ? 'panel' : undefined,
      webPreferences: {
        backgroundThrottling: false,
        contextIsolation: true,
        devTools: true,
        nodeIntegration: false,
        preload: preloadPath,
        sandbox: true,
      },
    });

    next.setAlwaysOnTop(true, isMac ? 'floating' : 'screen-saver');
    next.setHiddenInMissionControl?.(true);
    next.setIgnoreMouseEvents(true, { forward: true });

    try {
      next.setVisibleOnAllWorkspaces(true, {
        skipTransformProcessType: true,
        visibleOnFullScreen: true,
      });
    } catch {
      // Best effort on environments without workspace flags.
    }

    wireWindow?.(next);
    next.webContents.on('did-finish-load', sendState);
    next.once('ready-to-show', () => {
      if (!next.isDestroyed() && state !== 'hidden') {
        next.showInactive();
      }
    });
    next.on('closed', () => {
      if (window === next) {
        window = null;
      }
    });

    const query = 'surface=wake-indicator&surfaceId=surface-wake-indicator';
    if (isDev && devServerUrl) {
      void next.loadURL(`${devServerUrl.replace(/\/$/, '')}/?${query}`).catch((err) => {
        log?.(`Wake indicator dev load failed: ${String(err)}`);
      });
    } else {
      void next.loadFile(distHtmlPath, { search: query }).catch((err) => {
        log?.(`Wake indicator file load failed: ${String(err)}`);
      });
    }

    return next;
  };

  const setState = (value: unknown) => {
    state = normalizeWakeIndicatorState(value);

    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }

    if (state === 'hidden') {
      sendState();
      hideTimer = setTimeout(() => {
        hideTimer = null;
        if (state === 'hidden' && window && !window.isDestroyed()) {
          window.hide();
        }
      }, WAKE_INDICATOR_FADE_MS);
      return;
    }

    if (!window || window.isDestroyed()) {
      window = spawn();
    } else {
      reposition();
      sendState();
      window.showInactive();
    }
  };

  const close = () => {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (window && !window.isDestroyed()) {
      window.close();
    }
    window = null;
    state = 'hidden';
  };

  return {
    close,
    getState: () => state,
    reposition,
    setState,
  };
}
