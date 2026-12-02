import { app, BrowserWindow, dialog, shell } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import { getWindowCloseGuardState, registerSystemBridge } from './bridge/SystemBridge.js';
import { registerLocalizationBridge } from './bridge/LocalizationBridge.js';
import { initializeGatewayIpcBridge } from './bridge/gateway/GatewayIpcBridge.js';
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

// The live acceptance harness sets this to exercise the built renderer while
// Electron is still unpackaged.
const forceDist = process.env.ZAVORTH_FORCE_DIST === '1';
const isDev = !forceDist && (process.env.NODE_ENV === 'development' || !app.isPackaged);
const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5174';

function cleanupRegisteredBridges(): void {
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
}

async function createMainWindow(): Promise<BrowserWindow> {
  cleanupRegisteredBridges();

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
      webviewTag: true,
    },
    show: false,
  });

  cleanupBridge = registerSystemBridge(window, process.cwd());
  cleanupLocalizationBridge = registerLocalizationBridge();
  cleanupGatewayIpc = initializeGatewayIpcBridge(window);

  window.once('ready-to-show', () => {
    window.show();
  });

  window.on('close', (event) => {
    const guard = getWindowCloseGuardState(window);
    if (!guard.hasActiveTasks || !guard.confirmOnClose) {
      return;
    }
    const choice = dialog.showMessageBoxSync(window, {
      type: 'warning',
      buttons: ['Keep Running', 'Quit'],
      defaultId: 0,
      cancelId: 0,
      title: 'Active Tasks Running',
      message: 'Tasks are still running in Zavorth.',
      detail: 'Closing the window will interrupt active background tasks. Are you sure you want to quit?',
    });
    if (choice === 0) {
      event.preventDefault();
    }
  });

  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
  });

  window.webContents.setWindowOpenHandler((details) => {
    void shell.openExternal(details.url);
    return { action: 'deny' };
  });

  if (isDev) {
    try {
      await window.loadURL(devServerUrl);
    } catch {
      // Dev server might take a second to start
      setTimeout(() => {
        if (!window.isDestroyed()) {
          void window.loadURL(devServerUrl);
        }
      }, 1000);
    }
  } else {
    const indexPath = path.join(__dirname, '../dist/index.html');
    await window.loadFile(indexPath);
  }

  return window;
}

app.whenReady().then(async () => {
  mainWindow = await createMainWindow();

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = await createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  cleanupRegisteredBridges();
});

app.on('window-all-closed', () => {
  cleanupRegisteredBridges();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
