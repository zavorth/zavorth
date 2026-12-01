import { app, BrowserWindow, globalShortcut, ipcMain } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import { registerSystemBridge } from './bridge/SystemBridge.js';
import { handleExternalWindowOpen } from './bridge/SystemFileBridge.js';
import { registerLocalizationBridge } from './bridge/LocalizationBridge.js';
import { registerSecretsVaultHandlers } from './bridge/SecretsVaultBridge.js';
import { registerFindInPageHandlers, registerFindInPageWindow } from './find-in-page.js';
import { registerSurfaceWindowHandlers } from './surfaces/SurfaceWindowManager.js';
import { createIslandWindowController } from './surfaces/island-window-controller.js';
import { registerIslandIpc } from './surfaces/island-ipc.js';
import {
  createCompanionShortcutController,
  createCompanionWindowController,
  DesktopScreenCaptureAdapter,
  readCompanionSettings,
  registerCompanionIpc,
  type CompanionShortcutController,
  type CompanionWindowController,
} from './surfaces/companion/index.js';
import { registerPetOverlayIpc } from './surfaces/pet-overlay-ipc.js';
import { createIntroRevealWindowController } from './surfaces/intro-reveal-window.js';
import { createWakeIndicatorWindowController } from './surfaces/wake-indicator-window.js';
import { registerConversationBridge } from './bridge/conversation/ConversationBridge.js';
import {
  TRANSPARENT_OVERLAY_COLOR,
  WINDOW_CONTROLS_OVERLAY_HEIGHT,
  usesWindowControlsOverlay,
} from './bridge/WindowChrome.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;
let petOverlayWindow: BrowserWindow | null = null;
let cleanupBridge: (() => void) | null = null;
let cleanupLocalizationBridge: (() => void) | null = null;
let cleanupFindInPage: (() => void) | null = null;
let cleanupSurfaces: (() => void) | null = null;
let cleanupIslandIpc: (() => void) | null = null;
let cleanupCompanionIpc: (() => void) | null = null;
let cleanupPetOverlayIpc: (() => void) | null = null;
let cleanupQuickEntryRelay: (() => void) | null = null;
let cleanupWakeIndicatorIpc: (() => void) | null = null;
let islandController: ReturnType<typeof createIslandWindowController> | null = null;
let companionController: CompanionWindowController | null = null;
let companionShortcut: CompanionShortcutController | null = null;
let introRevealController: ReturnType<typeof createIntroRevealWindowController> | null = null;
let wakeIndicatorController: ReturnType<typeof createWakeIndicatorWindowController> | null = null;
let cleanupSecretsVault: (() => void) | null = null;
let cleanupConversationBridge: (() => void) | null = null;

const isDev =
  process.env.ZAVORTH_FORCE_DIST !== '1' &&
  (process.env.NODE_ENV === 'development' || !app.isPackaged);
const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5174';

function logDesktopDiagnostic(message: string): void {
  if (process.env.ZAVORTH_DESKTOP_DIAGNOSTICS === '1') {
    console.error(`[desktop] ${new Date().toISOString()} ${message}`);
  }
}

function wireWindowDiagnostics(window: BrowserWindow, surface: string): void {
  window.webContents.on('did-start-loading', () => {
    logDesktopDiagnostic(`${surface} did-start-loading`);
  });
  window.webContents.on('did-finish-load', () => {
    logDesktopDiagnostic(`${surface} did-finish-load`);
  });
  window.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    logDesktopDiagnostic(`${surface} did-fail-load ${errorCode}: ${errorDescription}`);
  });
  window.webContents.on('console-message', (details) => {
    if (details.level === 'error' || details.level === 'warning') {
      logDesktopDiagnostic(
        `${surface} console ${details.level}: ${details.message.slice(0, 2000)} (${details.sourceId}:${details.lineNumber})`,
      );
    }
  });
  window.webContents.on('render-process-gone', (_event, details) => {
    logDesktopDiagnostic(`${surface} render-process-gone ${details.reason}`);
  });
}

function registerSurfaceUrlLoader(
  win: BrowserWindow,
  distHtmlPath: string,
  surface: string,
  surfaceId: string,
): void {
  const query = `surface=${encodeURIComponent(surface)}&surfaceId=${encodeURIComponent(surfaceId)}`;
  if (isDev) {
    void win.loadURL(`${devServerUrl.replace(/\/$/, '')}/?${query}`);
  } else {
    void win.loadFile(distHtmlPath, { search: query });
  }
}

async function createMainWindow(): Promise<BrowserWindow> {
  const preloadPath = path.join(__dirname, 'preload.cjs');
  const distHtmlPath = path.join(__dirname, '../dist/index.html');

  const window = new BrowserWindow({
    width: 1380,
    height: 890,
    minWidth: 960,
    minHeight: 640,
    titleBarStyle: 'hidden',
    titleBarOverlay: usesWindowControlsOverlay(process.platform)
      ? {
          color: TRANSPARENT_OVERLAY_COLOR,
          symbolColor: TRANSPARENT_OVERLAY_COLOR,
          height: WINDOW_CONTROLS_OVERLAY_HEIGHT,
        }
      : false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
    show: false,
  });
  wireWindowDiagnostics(window, 'main');
  logDesktopDiagnostic('main window created');

  cleanupConversationBridge = registerConversationBridge({
    databasePath:
      process.env.ZAVORTH_DESKTOP_CONVERSATIONS_DB ??
      path.join(app.getPath('userData'), 'conversations', 'conversations.sqlite'),
    legacyGroupsPath:
      process.env.ZAVORTH_GATEWAY_SESSION_GROUPS_FILE ??
      path.resolve(process.cwd(), 'data', 'runtime', 'gateway-session-groups.json'),
  }).cleanup;

  const surfaceHandlers = registerSurfaceWindowHandlers(window, { isDev, devServerUrl });
  cleanupSurfaces = surfaceHandlers.cleanup;

  const onQuickEntrySubmit = (_event: Electron.IpcMainEvent, payload: unknown) => {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send('zavorth:quick-entry:submit', payload);
    }
    surfaceHandlers.manager.hideSurface('surface-quick-entry');
  };
  const onQuickEntryDismiss = () => {
    surfaceHandlers.manager.hideSurface('surface-quick-entry');
  };
  const onQuickEntryState = (_event: Electron.IpcMainEvent, payload: unknown) => {
    surfaceHandlers.manager.updatePayload('surface-quick-entry', {
      quickEntryState: payload,
    });
  };
  ipcMain.on('zavorth:quick-entry:submit', onQuickEntrySubmit);
  ipcMain.on('zavorth:quick-entry:dismiss', onQuickEntryDismiss);
  ipcMain.on('zavorth:quick-entry:state', onQuickEntryState);
  cleanupQuickEntryRelay = () => {
    ipcMain.removeListener('zavorth:quick-entry:submit', onQuickEntrySubmit);
    ipcMain.removeListener('zavorth:quick-entry:dismiss', onQuickEntryDismiss);
    ipcMain.removeListener('zavorth:quick-entry:state', onQuickEntryState);
  };

  cleanupBridge = registerSystemBridge(window, process.cwd(), {
    onActivateQuickEntry: () => {
      void surfaceHandlers.manager.toggleQuickEntryWindow();
    },
  });
  cleanupLocalizationBridge = registerLocalizationBridge();

  islandController = createIslandWindowController({
    isDev,
    devServerUrl,
    isMac: process.platform === 'darwin',
    preloadPath,
    distHtmlPath,
  });
  cleanupIslandIpc = registerIslandIpc({
    getMainWindow: () => mainWindow,
    getIslandController: () => islandController!,
  });

  companionController = createCompanionWindowController({
    isMac: process.platform === 'darwin',
    isWindows: process.platform === 'win32',
    devServer: isDev ? devServerUrl : undefined,
    preloadPath,
    rendererIndex: () => distHtmlPath,
  });
  const screenCapturer = new DesktopScreenCaptureAdapter();
  cleanupCompanionIpc = registerCompanionIpc({
    getWindowController: () => companionController!,
    onCaptureScreen: () => screenCapturer.captureActiveDisplay(),
    onDispatchPrompt: async (prompt, attachmentIds) => {
      if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
        window.webContents.send('zavorth:companion:action', { prompt, attachmentIds });
        return { ok: true };
      }
      return { ok: false, error: 'Main window unavailable' };
    },
  });
  companionShortcut = createCompanionShortcutController(globalShortcut, () => {
    companionController?.toggle();
  });
  const companionPrefs = readCompanionSettings(app.getPath('userData'));
  companionShortcut.apply(companionPrefs.shortcut, companionPrefs.enabled);

  const openPetOverlay = (rawBounds: unknown) => {
    if (petOverlayWindow && !petOverlayWindow.isDestroyed()) {
      petOverlayWindow.showInactive();
      return;
    }
    const rect =
      rawBounds && typeof rawBounds === 'object'
        ? (rawBounds as { x?: number; y?: number; width?: number; height?: number })
        : {};
    petOverlayWindow = new BrowserWindow({
      x: typeof rect.x === 'number' ? Math.round(rect.x) : 80,
      y: typeof rect.y === 'number' ? Math.round(rect.y) : 80,
      width: typeof rect.width === 'number' ? Math.max(120, Math.round(rect.width)) : 240,
      height: typeof rect.height === 'number' ? Math.max(120, Math.round(rect.height)) : 300,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      hasShadow: false,
      focusable: false,
      show: false,
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
      },
    });
    petOverlayWindow.setAlwaysOnTop(true, process.platform === 'darwin' ? 'floating' : 'screen-saver');
    petOverlayWindow.once('ready-to-show', () => petOverlayWindow?.showInactive());
    petOverlayWindow.on('closed', () => {
      petOverlayWindow = null;
    });
    registerSurfaceUrlLoader(petOverlayWindow, distHtmlPath, 'pet-overlay', 'surface-pet-overlay');
  };
  const closePetOverlay = () => {
    if (petOverlayWindow && !petOverlayWindow.isDestroyed()) {
      petOverlayWindow.close();
    }
    petOverlayWindow = null;
  };
  cleanupPetOverlayIpc = registerPetOverlayIpc({
    getMainWindow: () => mainWindow,
    getPetOverlayWindow: () => petOverlayWindow,
    openPetOverlay,
    closePetOverlay,
  });

  introRevealController = createIntroRevealWindowController({
    isDev,
    devServerUrl,
    enabled: process.env.ZAVORTH_SKIP_INTRO !== '1',
    isMac: process.platform === 'darwin',
    log: logDesktopDiagnostic,
    wireWindow: (introWindow) => wireWindowDiagnostics(introWindow, 'intro'),
    mainWindow: () => mainWindow,
    preloadPath,
    distHtmlPath,
    showMain: () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    },
  });

  wakeIndicatorController = createWakeIndicatorWindowController({
    isDev,
    devServerUrl,
    isMac: process.platform === 'darwin',
    preloadPath,
    distHtmlPath,
  });
  const onWakeGet = () => wakeIndicatorController?.getState() ?? 'hidden';
  const onWakeSet = (_event: Electron.IpcMainEvent, nextState: unknown) => {
    wakeIndicatorController?.setState(nextState);
  };
  ipcMain.handle('zavorth:wake-indicator:get', onWakeGet);
  ipcMain.on('zavorth:wake-indicator:set', onWakeSet);
  cleanupWakeIndicatorIpc = () => {
    ipcMain.removeHandler('zavorth:wake-indicator:get');
    ipcMain.removeListener('zavorth:wake-indicator:set', onWakeSet);
  };

  registerFindInPageWindow(window);

  window.once('ready-to-show', () => {
    window.show();
    islandController?.open();
  });

  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
    disposeAllResources();
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  window.webContents.setWindowOpenHandler(handleExternalWindowOpen);

  if (isDev) {
    try {
      await window.loadURL(devServerUrl);
    } catch {
      setTimeout(() => {
        void window.loadURL(devServerUrl);
      }, 1000);
    }
  } else {
    logDesktopDiagnostic('main loadFile start');
    await window.loadFile(distHtmlPath);
    logDesktopDiagnostic('main loadFile resolved');
  }

  return window;
}

function disposeAllResources(): void {
  if (cleanupConversationBridge) {
    cleanupConversationBridge();
    cleanupConversationBridge = null;
  }
  if (cleanupBridge) {
    cleanupBridge();
    cleanupBridge = null;
  }
  if (cleanupLocalizationBridge) {
    cleanupLocalizationBridge();
    cleanupLocalizationBridge = null;
  }
  if (cleanupFindInPage) {
    cleanupFindInPage();
    cleanupFindInPage = null;
  }
  if (cleanupSurfaces) {
    cleanupSurfaces();
    cleanupSurfaces = null;
  }
  if (cleanupQuickEntryRelay) {
    cleanupQuickEntryRelay();
    cleanupQuickEntryRelay = null;
  }
  if (cleanupIslandIpc) {
    cleanupIslandIpc();
    cleanupIslandIpc = null;
  }
  if (islandController) {
    islandController.destroy();
    islandController = null;
  }
  if (cleanupCompanionIpc) {
    cleanupCompanionIpc();
    cleanupCompanionIpc = null;
  }
  if (companionShortcut) {
    companionShortcut.dispose();
    companionShortcut = null;
  }
  if (companionController) {
    companionController.destroy();
    companionController = null;
  }
  if (cleanupPetOverlayIpc) {
    cleanupPetOverlayIpc();
    cleanupPetOverlayIpc = null;
  }
  if (petOverlayWindow && !petOverlayWindow.isDestroyed()) {
    petOverlayWindow.destroy();
    petOverlayWindow = null;
  }
  if (introRevealController) {
    introRevealController.destroy();
    introRevealController = null;
  }
  if (cleanupWakeIndicatorIpc) {
    cleanupWakeIndicatorIpc();
    cleanupWakeIndicatorIpc = null;
  }
  if (wakeIndicatorController) {
    wakeIndicatorController.close();
    wakeIndicatorController = null;
  }
  if (cleanupSecretsVault) {
    cleanupSecretsVault();
    cleanupSecretsVault = null;
  }
}

app.whenReady().then(async () => {
  cleanupFindInPage = registerFindInPageHandlers();
  cleanupSecretsVault = registerSecretsVaultHandlers();
  mainWindow = await createMainWindow();

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = await createMainWindow();
    }
  });
});

app.on('will-quit', () => {
  disposeAllResources();
  try {
    globalShortcut.unregisterAll();
  } catch {
    // Ignore globalShortcut shutdown cleanup errors.
  }
});

app.on('window-all-closed', () => {
  disposeAllResources();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
