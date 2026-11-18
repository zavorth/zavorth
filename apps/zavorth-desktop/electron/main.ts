import { app, BrowserWindow, shell } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import { registerSystemBridge } from './bridge/SystemBridge.js';
import { registerLocalizationBridge } from './bridge/LocalizationBridge.js';
import { initializeGatewayIpcBridge } from './bridge/gateway/GatewayIpcBridge.js';
import { registerFindInPageHandlers, registerFindInPageWindow } from './find-in-page.js';
import {
  TRANSPARENT_OVERLAY_COLOR,
  WINDOW_CONTROLS_OVERLAY_HEIGHT,
  usesWindowControlsOverlay,
} from './bridge/WindowChrome.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;
let cleanupBridge: (() => void) | null = null;
let cleanupLocalizationBridge: (() => void) | null = null;
let cleanupGatewayIpc: (() => void) | null = null;
let cleanupFindInPage: (() => void) | null = null;

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5174';

async function createMainWindow(): Promise<BrowserWindow> {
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
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
    show: false,
  });

  cleanupBridge = registerSystemBridge(window, process.cwd());
  cleanupLocalizationBridge = registerLocalizationBridge();
  cleanupGatewayIpc = initializeGatewayIpcBridge(window);
  registerFindInPageWindow(window);

  window.once('ready-to-show', () => {
    window.show();
  });

  window.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: 'deny' };
  });

  if (isDev) {
    try {
      await window.loadURL(devServerUrl);
    } catch {
      // Dev server might take a second to start
      setTimeout(() => {
        void window.loadURL(devServerUrl);
      }, 1000);
    }
  } else {
    const indexPath = path.join(__dirname, '../dist/index.html');
    await window.loadFile(indexPath);
  }

  return window;
}

app.whenReady().then(async () => {
  cleanupFindInPage = registerFindInPageHandlers();
  mainWindow = await createMainWindow();

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = await createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (cleanupBridge) {
    cleanupBridge();
    cleanupBridge = null;
  }
  if (cleanupLocalizationBridge) {
    cleanupLocalizationBridge();
    cleanupLocalizationBridge = null;
  }
  if (cleanupGatewayIpc) {
    cleanupGatewayIpc();
    cleanupGatewayIpc = null;
  }
  if (cleanupFindInPage) {
    cleanupFindInPage();
    cleanupFindInPage = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
