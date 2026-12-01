import { BrowserWindow, ipcMain, screen } from 'electron';

export const INTRO_REVEAL_WATCHDOG_MS = 34_000;
const INTRO_FROST_IN_MS = 500;
const INTRO_FROST_OUT_MS = 600;
const INTRO_REVEAL_FALLBACK_MS = 1_500;

export interface IntroRevealOpenPayload {
  readonly hideMain?: boolean;
}

export interface IntroRevealClosePayload {
  readonly showMain?: boolean;
}

export interface IntroRevealWindowOptions {
  readonly devServerUrl?: string;
  readonly isDev: boolean;
  readonly enabled: boolean;
  readonly isMac: boolean;
  readonly log?: (message: string) => void;
  readonly mainWindow: () => BrowserWindow | null;
  readonly preloadPath: string;
  readonly distHtmlPath: string;
  readonly showMain: () => void;
  readonly wireWindow?: (window: BrowserWindow) => void;
}

export function createIntroRevealWindowController({
  devServerUrl,
  isDev,
  enabled,
  isMac,
  log,
  mainWindow,
  preloadPath,
  distHtmlPath,
  showMain,
  wireWindow,
}: IntroRevealWindowOptions) {
  let introRevealWindow: BrowserWindow | null = null;
  let introRevealWatchdog: ReturnType<typeof setTimeout> | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let frostTimer: ReturnType<typeof setTimeout> | null = null;
  let mainFadeTimer: ReturnType<typeof setInterval> | null = null;
  let onboardingFlowHidMain = false;
  let revealed = false;

  const clearIntroRevealWatchdog = () => {
    if (introRevealWatchdog) {
      clearTimeout(introRevealWatchdog);
      introRevealWatchdog = null;
    }
  };

  const clearRevealFallback = () => {
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  };

  const reveal = () => {
    clearRevealFallback();
    if (revealed || !introRevealWindow || introRevealWindow.isDestroyed()) return;
    revealed = true;
    introRevealWindow.show();
    if (isMac) {
      try {
        introRevealWindow.setVibrancy('hud', { animationDuration: INTRO_FROST_IN_MS });
      } catch {
        // Vibrancy optional across OS builds.
      }
    }
  };

  const showMainAfterOnboarding = () => {
    onboardingFlowHidMain = false;
    const main = mainWindow();
    if (!main || main.isDestroyed()) return;

    if (mainFadeTimer) {
      clearInterval(mainFadeTimer);
    }

    const started = Date.now();
    main.setOpacity(0);
    showMain();
    mainFadeTimer = setInterval(() => {
      if (main.isDestroyed()) {
        if (mainFadeTimer) clearInterval(mainFadeTimer);
        mainFadeTimer = null;
        return;
      }

      const t = Math.min(1, (Date.now() - started) / 450);
      main.setOpacity(t * (2 - t));
      if (t >= 1) {
        if (mainFadeTimer) clearInterval(mainFadeTimer);
        mainFadeTimer = null;
      }
    }, 16);
  };

  const spawnIntroRevealWindow = (): BrowserWindow => {
    revealed = false;
    const win = new BrowserWindow({
      ...screen.getPrimaryDisplay().bounds,
      alwaysOnTop: true,
      backgroundColor: '#00000000',
      focusable: true,
      frame: false,
      fullscreenable: false,
      hasShadow: false,
      hiddenInMissionControl: isMac,
      maximizable: false,
      minimizable: false,
      movable: false,
      resizable: false,
      show: false,
      skipTaskbar: !isMac,
      transparent: true,
      type: isMac ? 'panel' : undefined,
      visualEffectState: isMac ? 'active' : undefined,
      webPreferences: {
        backgroundThrottling: false,
        contextIsolation: true,
        devTools: true,
        nodeIntegration: false,
        preload: preloadPath,
        sandbox: true,
      },
    });

    win.setAlwaysOnTop(true, 'screen-saver');
    if (isMac) {
      try {
        win.setVisibleOnAllWorkspaces(true, {
          visibleOnFullScreen: true,
          skipTransformProcessType: true,
        });
      } catch {
        // Best effort workspace visibility.
      }
    }

    wireWindow?.(win);
    win.webContents.once('did-finish-load', () => {
      clearRevealFallback();
      fallbackTimer = setTimeout(reveal, INTRO_REVEAL_FALLBACK_MS);
    });
    win.on('closed', () => {
      clearRevealFallback();
      introRevealWindow = null;
      clearIntroRevealWatchdog();
      if (onboardingFlowHidMain) {
        showMainAfterOnboarding();
      }
      const main = mainWindow();
      if (main && !main.isDestroyed()) {
        main.webContents.send('zavorth:intro-reveal:closed');
      }
    });

    const query = 'surface=intro&surfaceId=surface-intro';
    if (isDev && devServerUrl) {
      void win.loadURL(`${devServerUrl.replace(/\/$/, '')}/?${query}`).catch((err) => {
        log?.(`Intro reveal dev load failed: ${String(err)}`);
      });
    } else {
      void win.loadFile(distHtmlPath, { search: query }).catch((err) => {
        log?.(`Intro reveal file load failed: ${String(err)}`);
      });
    }

    return win;
  };

  const openIntroReveal = (payload: IntroRevealOpenPayload = {}) => {
    if (!enabled) {
      return { ok: false };
    }
    if (introRevealWindow && !introRevealWindow.isDestroyed()) {
      return { ok: true };
    }

    introRevealWindow = spawnIntroRevealWindow();
    introRevealWatchdog = setTimeout(() => closeIntroReveal({ showMain: true }), INTRO_REVEAL_WATCHDOG_MS);
    const main = mainWindow();
    if (payload.hideMain === true && main && !main.isDestroyed()) {
      onboardingFlowHidMain = true;
      main.hide();
    }
    return { ok: true };
  };

  const closeIntroReveal = (payload: IntroRevealClosePayload = {}) => {
    clearIntroRevealWatchdog();
    clearRevealFallback();
    const win = introRevealWindow;

    if (win && !win.isDestroyed() && !frostTimer) {
      if (isMac) {
        try {
          win.setVibrancy(null, { animationDuration: INTRO_FROST_OUT_MS });
        } catch {
          // Ignore optional vibrancy error.
        }
      }
      frostTimer = setTimeout(() => {
        frostTimer = null;
        if (!win.isDestroyed()) {
          win.close();
        }
      }, INTRO_FROST_OUT_MS);
    }

    if (payload.showMain === true && onboardingFlowHidMain) {
      showMainAfterOnboarding();
    }
    return { ok: true };
  };

  const onOpen = (_event: Electron.IpcMainInvokeEvent, payload?: IntroRevealOpenPayload) =>
    openIntroReveal(payload);
  const onClose = (_event: Electron.IpcMainInvokeEvent, payload?: IntroRevealClosePayload) =>
    closeIntroReveal(payload);
  const onReady = (event: Electron.IpcMainEvent) => {
    if (event.sender === introRevealWindow?.webContents) {
      reveal();
    }
  };
  const onSkip = (event: Electron.IpcMainEvent) => {
    const main = mainWindow();
    if (event.sender === introRevealWindow?.webContents && main && !main.isDestroyed()) {
      main.webContents.send('zavorth:intro-reveal:skip');
    }
  };

  ipcMain.handle('zavorth:intro-reveal:open', onOpen);
  ipcMain.handle('zavorth:intro-reveal:close', onClose);
  ipcMain.on('zavorth:intro-reveal:ready', onReady);
  ipcMain.on('zavorth:intro-reveal:skip', onSkip);

  const destroy = () => {
    clearIntroRevealWatchdog();
    clearRevealFallback();
    if (frostTimer) {
      clearTimeout(frostTimer);
      frostTimer = null;
    }
    if (mainFadeTimer) {
      clearInterval(mainFadeTimer);
      mainFadeTimer = null;
    }
    onboardingFlowHidMain = false;
    introRevealWindow?.destroy();
    introRevealWindow = null;
    ipcMain.removeHandler('zavorth:intro-reveal:open');
    ipcMain.removeHandler('zavorth:intro-reveal:close');
    ipcMain.removeListener('zavorth:intro-reveal:ready', onReady);
    ipcMain.removeListener('zavorth:intro-reveal:skip', onSkip);
  };

  return { destroy, openIntroReveal, closeIntroReveal, showMainAfterOnboarding };
}
