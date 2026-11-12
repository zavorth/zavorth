import { app, BrowserWindow, clipboard, globalShortcut, ipcMain, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'path';
import { fileURLToPath } from 'url';
import { registerSystemBridge } from './bridge/SystemBridge.js';
import { registerLocalizationBridge } from './bridge/LocalizationBridge.js';
import { IPC_CHANNELS, type IslandHotkeyAction } from './bridge/IpcContracts.js';
import {
  registerVoiceDictationBridge,
  unregisterVoiceDictationBridge,
} from './bridge/VoiceDictationBridge.js';
import { createVoiceDictationHost } from './bridge/VoiceDictationHost.js';
import { createRuntimeVoiceDictationComposer } from './bridge/VoiceDictationRuntime.js';
import { createRuntimeVoiceDictationConsent } from './bridge/VoiceDictationConsent.js';
import { HotkeyBridge } from './bridge/HotkeyBridge.js';
import {
  createRuntimeVoiceHotkeyOwner,
  watchRuntimeVoiceHotkeys,
} from './bridge/VoiceHotkeyRuntime.js';
import {
  findSourceRuntimeRoot,
  isZavorthRuntimeRoot,
  resolveVoiceRuntimeRoot,
  type VoiceRuntimeRootFileSystem,
} from './bridge/VoiceRuntimeRoot.js';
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
let cleanupVoiceBridge: (() => void) | null = null;
let hotkeyBridge: HotkeyBridge | null = null;
let stopHotkeyWatch: (() => void) | null = null;

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5174';

/**
 * The operator the voice grants belong to.
 *
 * The consent is per capability and per operator, so the desktop needs a
 * stable identity of its own: the grant the operator gives here is the one
 * the desktop asks about, and it survives the process.
 *
 * The identity itself belongs to the runtime, because the agent that grants a
 * capability from the chat must reach the dictation this desktop runs. The
 * runtime contract is loaded with a literal `require` for the same reason the
 * consent is: the Electron project does not compile the repository runtime.
 */
function voiceOperatorId(): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { VOICE_DICTATION_OPERATOR_ID } = require(
    '../../../src/contracts/voice/VoiceDictationContract.js',
  ) as { VOICE_DICTATION_OPERATOR_ID: string };
  return VOICE_DICTATION_OPERATOR_ID;
}

/** The filesystem the voice runtime root reads. */
const voiceFileSystem: VoiceRuntimeRootFileSystem = {
  exists: (target) => fs.existsSync(target),
  readFile: (target) => fs.readFileSync(target, 'utf-8'),
};

/**
 * Where the runtime keeps the consent grants and the receipts.
 *
 * The desktop and the runtime are two processes with two working
 * directories, so the root is resolved by the ladder of the runtime root —
 * never guessed from the current directory.
 */
function resolveVoiceProjectRoot(): string | undefined {
  const zavorthHome = path.join(os.homedir(), '.zavorth');
  const sourceRoot = findSourceRuntimeRoot(__dirname, voiceFileSystem);

  return resolveVoiceRuntimeRoot({
    env: process.env,
    candidates: sourceRoot ? [sourceRoot, path.join(zavorthHome, 'agent')] : [path.join(zavorthHome, 'agent')],
    isRuntimeRoot: (root) => isZavorthRuntimeRoot(root, voiceFileSystem),
    zavorthHome,
  });
}

/**
 * Registers the voice dictation and the shortcut that opens it.
 *
 * The renderer owns the microphone and the main process owns the decision:
 * the runtime owns the consent, the recognizer and the receipt, and the
 * desktop only brings the frames, the clipboard and the paste keystroke.
 */
function registerVoice(): void {
  const resolveProjectRoot = (): string | undefined => resolveVoiceProjectRoot();
  const log = (message: string): void => console.warn(`[voice] ${message}`);
  const operator = voiceOperatorId();

  const host = registerVoiceDictationBridge({
    ipc: ipcMain,
    createHost: (onEvent) =>
      createVoiceDictationHost({
        compose: createRuntimeVoiceDictationComposer({
          operator,
          // The consent grants and the receipts must land where the runtime
          // keeps its own state, or the doctor reads a file nobody wrote.
          resolveProjectRoot,
          clipboard: {
            writeText: (text: string) => {
              clipboard.writeText(text);
            },
          },
        }),
        onEvent,
        log,
      }),
    getVoiceWindow: () => mainWindow,
    createConsent: () =>
      createRuntimeVoiceDictationConsent({
        operator,
        resolveProjectRoot,
      }),
    log,
  });

  // The shortcuts belong to the runtime: the desktop registers what the
  // runtime says and tells it what the operator chose. The agent can change
  // a shortcut from the chat, so the desktop watches the file the runtime
  // writes and re-applies what it finds there.
  const hotkeyOwner = createRuntimeVoiceHotkeyOwner({ resolveProjectRoot });
  hotkeyBridge = new HotkeyBridge({
    shortcuts: globalShortcut,
    owner: hotkeyOwner,
    onAction: (action: IslandHotkeyAction) => {
      if (action === 'island.dictate') {
        host.toggle();
      }
    },
  });
  hotkeyBridge.registerAll();
  stopHotkeyWatch = watchRuntimeVoiceHotkeys({
    owner: hotkeyOwner,
    onChange: () => hotkeyBridge?.refresh(),
  });

  ipcMain.handle(IPC_CHANNELS.ISLAND_HOTKEYS_GET, () => hotkeyBridge?.getState() ?? { actions: [] });

  ipcMain.handle(IPC_CHANNELS.ISLAND_HOTKEYS_SET, (_event, payload: unknown) => {
    const request = toHotkeyRequest(payload);
    if (!request) {
      return { ok: false, error: 'unknown_action' as const };
    }
    return hotkeyBridge?.set(request.action, request.combo) ?? {
      ok: false,
      error: 'registration_failed' as const,
    };
  });

  cleanupVoiceBridge = () => {
    unregisterVoiceDictationBridge(ipcMain);
    ipcMain.removeHandler(IPC_CHANNELS.ISLAND_HOTKEYS_GET);
    ipcMain.removeHandler(IPC_CHANNELS.ISLAND_HOTKEYS_SET);
    stopHotkeyWatch?.();
    stopHotkeyWatch = null;
    hotkeyBridge?.unregisterAll();
    hotkeyBridge = null;
  };
}

/** Reads the hotkey request that crossed the IPC boundary. */
function toHotkeyRequest(
  payload: unknown,
): { action: IslandHotkeyAction; combo: string } | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }
  const request = payload as { action?: unknown; combo?: unknown };
  if (typeof request.action !== 'string' || typeof request.combo !== 'string') {
    return null;
  }
  return { action: request.action as IslandHotkeyAction, combo: request.combo };
}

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
  mainWindow = await createMainWindow();
  // The voice is registered once: the shortcut and the IPC channels belong
  // to the process, not to a window, and a second registration would take
  // the shortcut away from the first one.
  registerVoice();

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
  if (cleanupVoiceBridge) {
    cleanupVoiceBridge();
    cleanupVoiceBridge = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
