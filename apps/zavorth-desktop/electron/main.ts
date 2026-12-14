import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, powerMonitor, screen } from 'electron';
import fs from 'node:fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { installCrashForensics } from './crash-forensics.js';
import { describeDevCdpDecision, resolveDevCdpPort } from './dev-cdp.js';
import { notifyLauncherWindowRevealed } from './linux-launcher-ready.js';
import { isWslEnvironment, readWslWindowsClipboardImage } from './services/WslClipboardImage.js';
import { resolveRendererIndex } from './renderer-bundle.js';
import { readWindowBounds, writeWindowBounds } from './window-bounds.js';
import {
  getWindowCloseGuardState,
  registerSystemBridge,
  setWindowActiveTasks,
} from './bridge/SystemBridge.js';
import { registerVoiceDictationBridge } from './bridge/VoiceDictationBridge.js';
import { createRuntimeVoiceDictationComposer } from './bridge/VoiceDictationRuntime.js';
import { createRuntimeVoiceDictationConsent } from './bridge/VoiceDictationConsent.js';
import { registerExternalTerminalBridge } from './bridge/ExternalTerminalBridge.js';
import { zavorthCliCandidatePath } from './bridge/ExternalTerminalBackend.js';
import { isZavorthSourceRoot, resolveVoiceRuntimeRoot } from './runtime-root.js';
import { createPowerActivityRefcount } from './power-activity.js';
import { desktopBackendSpawnEnv, guestOnboardingEnabled } from './guest-onboarding.js';
import { createQuitTeardownCoordinator, type QuitTeardownCoordinator } from './quit-teardown.js';
import { createWindowRevealController } from './window-reveal.js';
import { installWindowRendererLifecycle } from './window-renderer-lifecycle.js';
import {
  decideWindowsSandboxLaunch,
  markerAfterSuccessfulBoot,
  readSandboxMarker,
  shouldRelaunchForGpuSandboxCrash,
  buildNoSandboxRelaunchArgs,
  writeSandboxMarker,
  type SandboxMarker,
} from './windows-sandbox-fallback.js';
import { browserWindowMaterialOptions, readPersistedWindowMaterial } from './window-material.js';
import {
  applyZoomLevel,
  clampZoomLevel,
  DEFAULT_ZOOM_LEVEL,
  installZoomReassertOnNavigation,
  installZoomReassertOnWindowEvents,
  percentToZoomLevel,
  restorePersistedZoomLevel,
  zoomLevelToPercent,
} from './zoom.js';
import { waitForUpdateClearance } from './updater/update-gate.js';
import { readLiveUpdateMarker } from './updater/update-marker.js';
import { resolveZavorthHome } from './updater/update-service.js';
import { decideBootstrapRepair } from './updater/bootstrap-repair-guard.js';
import { describeBootstrapFailure } from './updater/bootstrap-failure-copy.js';
import { handleExternalWindowOpen } from './bridge/SystemFileBridge.js';
import { IPC_CHANNELS, SURFACE_IPC_CHANNELS } from '../src/core/contracts/IpcContracts.js';
import { APP_LIFECYCLE_IPC_CHANNELS } from '../src/core/contracts/AppLifecycleIpc.js';
import { installAppLifecycle } from './app-lifecycle.js';
import { installTray, type TrayHandle } from './tray.js';
import { registerUpdateIpc } from './updater/update-service.js';
import type { DeepLinkTarget } from '../src/core/contracts/deep-link.js';
import { registerLocalizationBridge } from './bridge/LocalizationBridge.js';
import { initializeGatewayIpcBridge } from './bridge/gateway/GatewayIpcBridge.js';
import { registerSecretsVaultHandlers } from './bridge/SecretsVaultBridge.js';
import { registerFindInPageHandlers, registerFindInPageWindow } from './find-in-page.js';
import { registerSurfaceWindowHandlers } from './surfaces/SurfaceWindowManager.js';
import { registerChatPopoutWindow } from './surfaces/chat-popout-window.js';
import { createIslandWindowController } from './surfaces/island-window-controller.js';
import { registerIslandIpc } from './surfaces/island-ipc.js';
import {
  captureBrowserSelection,
  COMPANION_IPC_CHANNELS,
  createCompanionShortcutController,
  createCompanionWindowController,
  DesktopScreenCaptureAdapter,
  readCompanionSettings,
  registerCompanionIpc,
  sanitizeCompanionSettings,
  writeCompanionSettings,
  type ClipboardPort,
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
} from '../src/core/contracts/WindowChrome.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Last-chance main-process forensics: record faults synchronously to a crash
// log under userData so a Finder/Start-menu launch still leaves a trace.
installCrashForensics({
  log: (message) => {
    console.error(message);
    try {
      const crashLogPath = path.join(app.getPath('userData'), 'logs', 'main-crash.log');
      fs.mkdirSync(path.dirname(crashLogPath), { recursive: true });
      fs.appendFileSync(crashLogPath, `${new Date().toISOString()} ${message}\n`, 'utf8');
    } catch (error) {
      console.error('[main] failed to persist crash record:', error);
    }
  },
  flush: () => undefined,
});

// Dev-only renderer debugging port. Packaged builds never open it, whatever
// the environment says; the decision is pure in ./dev-cdp.ts.
const devCdpDecision = resolveDevCdpPort({
  env: process.env,
  isPackaged: app.isPackaged,
  devServer: process.env.VITE_DEV_SERVER_URL,
});
if (devCdpDecision.port !== null) {
  app.commandLine.appendSwitch('remote-debugging-port', String(devCdpDecision.port));
} else {
  const devCdpNote = describeDevCdpDecision(devCdpDecision);
  if (devCdpNote) console.warn(`[main] ${devCdpNote}`);
}

let mainWindow: BrowserWindow | null = null;
let petOverlayWindow: BrowserWindow | null = null;
let cleanupBridge: (() => void) | null = null;
let cleanupLocalizationBridge: (() => void) | null = null;
let cleanupGatewayIpc: (() => void) | null = null;
let cleanupFindInPage: (() => void) | null = null;
let cleanupSurfaces: (() => void) | null = null;
let cleanupChatPopout: (() => void) | null = null;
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
let trayHandle: TrayHandle | null = null;
let cleanupUpdateIpc: (() => void) | null = null;
let cleanupVoiceBridge: (() => void) | null = null;
let cleanupExternalTerminalBridge: (() => void) | null = null;
let cleanupZoomIpc: (() => void) | null = null;
let disposeRendererLifecycle: (() => void) | null = null;
let cleanupPowerListeners: (() => void) | null = null;
/** Set when the window-close dialog already confirmed this quit, so the
 *  async before-quit guard does not prompt a second time. */
let closeQuitConfirmed = false;

// One launch-time guest decision, stamped onto this process env so every
// backend spawned later inherits the explicit '1'/'0' (never a leak).
process.env = desktopBackendSpawnEnv(process.env, guestOnboardingEnabled());

const zavorthHome = resolveZavorthHome();
const updateInFlightRef = { current: false };
const powerActivity = createPowerActivityRefcount();

// Windows sandbox recovery: decide once at startup, before any window.
// The marker advances on every launch; a clean ready-to-show marks `ok`.
let sandboxFallbackActive = false;
let sandboxFallbackReason: SandboxMarker['reason'];
let sandboxRelaunchAttempted = false;

function applyWindowsSandboxDecision(): void {
  if (process.platform !== 'win32') {
    return;
  }

  const userDataDir = app.getPath('userData');
  const marker = readSandboxMarker(userDataDir);
  const decision = decideWindowsSandboxLaunch({
    platform: process.platform,
    argv: process.argv,
    env: process.env,
    marker,
    appVersion: app.getVersion(),
  });

  writeSandboxMarker(userDataDir, decision.nextMarker);
  sandboxFallbackActive = decision.enable && decision.reason !== 'already-enabled';
  sandboxFallbackReason = decision.nextMarker.reason;

  if (decision.enable) {
    if (!process.argv.includes('--no-sandbox')) {
      app.commandLine.appendSwitch('no-sandbox');
    }
    process.env.ELECTRON_DISABLE_SANDBOX = '1';
    console.warn(`[main] Windows sandbox fallback engaged (${decision.reason}); relaunching is not required this boot.`);
  }

  app.on('child-process-gone', (_event, details) => {
    if (sandboxRelaunchAttempted) {
      return;
    }
    const alreadyNoSandbox = process.argv.includes('--no-sandbox') || process.env.ELECTRON_DISABLE_SANDBOX === '1';
    if (
      shouldRelaunchForGpuSandboxCrash({
        platform: process.platform,
        details: details as { type?: string; exitCode?: number | string },
        alreadyNoSandbox,
        relaunchAttempted: sandboxRelaunchAttempted,
      })
    ) {
      sandboxRelaunchAttempted = true;
      console.warn('[main] GPU sandbox breakpoint death detected; relaunching with --no-sandbox.');
      app.relaunch({ args: buildNoSandboxRelaunchArgs(process.argv.slice(1)) });
      app.exit(0);
    }
  });
}

applyWindowsSandboxDecision();

function resolveZavorthCliPath(): string {
  return zavorthCliCandidatePath(zavorthHome, process.env, process.platform);
}

// Voice runtime root ladder (one resolver, runtime-root.ts): explicit env
// override, then the dev source checkout, then the canonical install,
// then the profile home.
const voiceSourceRepoRoot = app.isPackaged ? null : path.resolve(app.getAppPath(), '../..');
const resolveVoiceProjectRoot = (): string | undefined =>
  resolveVoiceRuntimeRoot({
    env: process.env,
    sourceRepoRoot: voiceSourceRepoRoot,
    activeRuntimeRoot: path.join(zavorthHome, 'agent'),
    zavorthHome,
    isRuntimeRoot: (root) => isZavorthSourceRoot(root),
  });

const isDev =
  process.env.ZAVORTH_FORCE_DIST !== '1' &&
  (process.env.NODE_ENV === 'development' || !app.isPackaged);
const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5174';

function dispatchDeepLink(target: DeepLinkTarget): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(APP_LIFECYCLE_IPC_CHANNELS.DEEP_LINK, target);
}

const appLifecycle = installAppLifecycle(app, {
  getMainWindow: () => mainWindow,
  dispatchDeepLink,
  isDev,
});

ipcMain.on(APP_LIFECYCLE_IPC_CHANNELS.DEEP_LINK_READY, () => appLifecycle.markRendererReady());
cleanupUpdateIpc = registerUpdateIpc({
  ipcMain,
  app,
  zavorthHome,
  zavorthCliPath: resolveZavorthCliPath(),
  updateInFlightRef,
  onHandedOff: () => {
    // The updater was spawned and observed alive; dwell briefly, then quit
    // so it owns the tree (the quit path runs the async teardown).
    setTimeout(() => app.quit(), 500);
  },
});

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
  cleanupRegisteredBridges();
  cleanupZoomIpc?.();
  cleanupZoomIpc = null;
  disposeRendererLifecycle?.();
  disposeRendererLifecycle = null;
  cleanupVoiceBridge?.();
  cleanupVoiceBridge = null;
  cleanupExternalTerminalBridge?.();
  cleanupExternalTerminalBridge = null;
  cleanupChatPopout?.();
  cleanupChatPopout = null;

  const preloadPath = path.join(__dirname, 'preload.cjs');
  const asarIndexPath = path.join(__dirname, '../dist/index.html');
  const unpackedIndexPath = asarIndexPath.replace(/app\.asar(?=$|[\\/])/, 'app.asar.unpacked');
  const rendererResolution = resolveRendererIndex(
    app.isPackaged ? [unpackedIndexPath, asarIndexPath] : [asarIndexPath],
    {},
    (candidate, missing) => {
      console.warn(
        `[main] skipping torn renderer bundle at ${candidate}: ${missing.length} module file(s) missing (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ', …' : ''})`,
      );
    },
  );
  if (rendererResolution.missing.length > 0) {
    console.error(
      '[main] every renderer bundle is incomplete. The last update replaced the app while its files were locked. Repair by reinstalling the desktop app.',
    );
  }
  const distHtmlPath = rendererResolution.index ?? asarIndexPath;
  const windowBoundsPath = path.join(app.getPath('userData'), 'window-bounds.json');
  const initialBounds = readWindowBounds(windowBoundsPath, screen.getAllDisplays());

  const window = new BrowserWindow({
    x: initialBounds.x,
    y: initialBounds.y,
    width: initialBounds.width,
    height: initialBounds.height,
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
    // Born-with-material: the persisted translucency choice applies at
    // creation (Windows `backgroundMaterial`); runtime swaps stay in
    // SystemBridge's WINDOW_SET_MATERIAL handler.
    ...browserWindowMaterialOptions(readPersistedWindowMaterial(app.getPath('userData')), process.platform),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: true,
    },
    show: false,
  });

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

  const chatPopout = registerChatPopoutWindow({
    isDev,
    devServerUrl,
    distHtmlPath,
    preloadPath,
    userDataPath: app.getPath('userData'),
  });
  cleanupChatPopout = chatPopout.cleanup;

  const onQuickEntrySubmit = (_event: Electron.IpcMainEvent, payload: unknown) => {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send(IPC_CHANNELS.QUICK_ENTRY_SUBMIT, payload);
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
  ipcMain.on(IPC_CHANNELS.QUICK_ENTRY_SUBMIT, onQuickEntrySubmit);
  ipcMain.on(IPC_CHANNELS.QUICK_ENTRY_DISMISS, onQuickEntryDismiss);
  ipcMain.on(IPC_CHANNELS.QUICK_ENTRY_STATE, onQuickEntryState);
  cleanupQuickEntryRelay = () => {
    ipcMain.removeListener(IPC_CHANNELS.QUICK_ENTRY_SUBMIT, onQuickEntrySubmit);
    ipcMain.removeListener(IPC_CHANNELS.QUICK_ENTRY_DISMISS, onQuickEntryDismiss);
    ipcMain.removeListener(IPC_CHANNELS.QUICK_ENTRY_STATE, onQuickEntryState);
  };

  cleanupBridge = registerSystemBridge(window, process.cwd(), {
    onActivateQuickEntry: () => {
      void surfaceHandlers.manager.toggleQuickEntryWindow();
    },
  });
  cleanupLocalizationBridge = registerLocalizationBridge();
  cleanupGatewayIpc = initializeGatewayIpcBridge(window);

  // Voice dictation: the island surface owns the microphone. While a
  // session is live the close guard also counts it as active work (the
  // voice bridge owns the flag; the renderer keeps its confirm pref).
  let voiceOwnsGuard = false;
  cleanupVoiceBridge = registerVoiceDictationBridge({
    getVoiceWindow: () => {
      const islandWindow = islandController?.getWindow();
      if (islandWindow && !islandWindow.isDestroyed()) {
        return islandWindow;
      }
      return window.isDestroyed() ? null : window;
    },
    setDictationActive: (active) => {
      if (window.isDestroyed()) return;
      if (active) {
        voiceOwnsGuard = true;
        setWindowActiveTasks(window, true);
      } else if (voiceOwnsGuard) {
        voiceOwnsGuard = false;
        setWindowActiveTasks(window, false);
      }
    },
    powerActivity,
    compose: createRuntimeVoiceDictationComposer({
      operator: 'cli-operator',
      resolveProjectRoot: resolveVoiceProjectRoot,
      clipboard: {
        writeText: (text: string) => {
          clipboard.writeText(text);
        },
      },
    }),
    createConsent: () =>
      createRuntimeVoiceDictationConsent({
        operator: 'cli-operator',
        resolveProjectRoot: resolveVoiceProjectRoot,
      }),
    log: (message) => console.warn(`[voice] ${message}`),
  }).cleanup;

  cleanupExternalTerminalBridge = registerExternalTerminalBridge({
    ipcMain,
    getUserDataDir: () => app.getPath('userData'),
    getHomeDir: () => app.getPath('home'),
    zavorthHome,
    sourceRepoRoot: voiceSourceRepoRoot,
    log: (message) => console.warn(`[terminal] ${message}`),
  });

  // Native zoom (main window only): persisted level re-asserted across
  // window events and in-page navigation so it never silently drops.
  const zoomStatePath = path.join(app.getPath('userData'), 'zoom-state.json');
  const readPersistedZoomLevel = (): number => {
    try {
      const raw = JSON.parse(fs.readFileSync(zoomStatePath, 'utf8')) as { level?: unknown };
      return typeof raw.level === 'number' ? clampZoomLevel(raw.level) : DEFAULT_ZOOM_LEVEL;
    } catch {
      return DEFAULT_ZOOM_LEVEL;
    }
  };
  let currentZoomLevel = readPersistedZoomLevel();
  const persistZoomLevel = (level: number): void => {
    try {
      fs.writeFileSync(zoomStatePath, `${JSON.stringify({ level })}\n`, 'utf8');
    } catch (error) {
      console.warn('[main] failed to persist zoom level:', error);
    }
  };
  const reassertZoom = (): void => {
    if (window.isDestroyed() || window.webContents.isDestroyed()) return;
    currentZoomLevel = restorePersistedZoomLevel(window.webContents, currentZoomLevel);
  };
  installZoomReassertOnWindowEvents(window, reassertZoom);
  installZoomReassertOnNavigation(window.webContents, reassertZoom);
  const handleZoomGet = (): { level: number; percent: number } => ({
    level: currentZoomLevel,
    percent: zoomLevelToPercent(currentZoomLevel),
  });
  const handleZoomSetPercent = (
    _event: Electron.IpcMainInvokeEvent,
    percent: unknown,
  ): { level: number; percent: number } => {
    if (window.isDestroyed() || window.webContents.isDestroyed()) {
      return handleZoomGet();
    }
    currentZoomLevel = applyZoomLevel(window.webContents, percentToZoomLevel(Number(percent)));
    persistZoomLevel(currentZoomLevel);
    return handleZoomGet();
  };
  ipcMain.handle(IPC_CHANNELS.ZOOM_GET, handleZoomGet);
  ipcMain.handle(IPC_CHANNELS.ZOOM_SET_PERCENT, handleZoomSetPercent);
  cleanupZoomIpc = () => {
    ipcMain.removeHandler(IPC_CHANNELS.ZOOM_GET);
    ipcMain.removeHandler(IPC_CHANNELS.ZOOM_SET_PERCENT);
  };

  // Renderer crash recovery: bounded reload on crash/OOM and on main-frame
  // load failure; exhausted budget surfaces a visible error page.
  disposeRendererLifecycle = installWindowRendererLifecycle(window, {
    kind: 'main',
    reloadOnFailedLoad: true,
    callbacks: {
      log: (message) => console.warn(`[main] ${message}`),
      reload: () => window.webContents.reload(),
      onFailedLoadBudgetExhausted: () => {
        if (window.isDestroyed()) return;
        const html =
          '<!doctype html><meta charset="utf-8"><title>Zavorth failed to load</title>' +
          '<body style="font:15px system-ui;margin:3rem;text-align:center">' +
          '<h2>Zavorth could not finish loading</h2>' +
          '<p>The app bundle may be damaged by an interrupted update. ' +
          'Quit and reinstall Zavorth, then relaunch.</p></body>';
        void window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch((error: unknown) => {
          console.warn('[main] failed to show load-error page:', error);
        });
      },
    },
  });

  islandController = createIslandWindowController({
    isDev,
    devServerUrl,
    isMac: process.platform === 'darwin',
    preloadPath,
    distHtmlPath,
    // Same lifecycle channel SurfaceWindowManager uses, so FloatingSurfacesHost
    // marks 'island' native-owned and suppresses the embedded pill.
    onLifecycleEvent: (evt) => {
      if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
        window.webContents.send(SURFACE_IPC_CHANNELS.LIFECYCLE, evt);
      }
    },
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
  const isTrustedCompanionSender = (event: unknown, scope: 'app' | 'main'): boolean => {
    const sender = (event as { sender?: { id?: unknown } } | null)?.sender;
    const senderId = typeof sender?.id === 'number' ? sender.id : null;
    if (senderId === null) return false;
    if (
      !window.isDestroyed() &&
      !window.webContents.isDestroyed() &&
      window.webContents.id === senderId
    ) {
      return true;
    }
    if (scope === 'main') return false;
    const companionWindow = companionController?.getWindow();
    return Boolean(
      companionWindow &&
        !companionWindow.isDestroyed() &&
        !companionWindow.webContents.isDestroyed() &&
        companionWindow.webContents.id === senderId,
    );
  };
  const screenCapturer = new DesktopScreenCaptureAdapter();
  const sendToMain = (channel: string, payload: unknown): boolean => {
    if (window.isDestroyed() || window.webContents.isDestroyed()) return false;
    window.webContents.send(channel, payload);
    return true;
  };
  cleanupCompanionIpc = registerCompanionIpc({
    getWindowController: () => companionController!,
    isTrustedSender: isTrustedCompanionSender,
    sendToMain,
    onCaptureScreen: () => screenCapturer.captureActiveDisplay(),
    onGetSettings: () => readCompanionSettings(app.getPath('userData')),
    onUpdateSettings: (patch) => {
      const userDataDir = app.getPath('userData');
      const current = readCompanionSettings(userDataDir);
      const next = sanitizeCompanionSettings({
        ...current,
        ...(patch && typeof patch === 'object' ? patch : {}),
      });
      const persisted = writeCompanionSettings(userDataDir, next);
      const applied = companionShortcut
        ? companionShortcut.apply(next.shortcut, next.enabled)
        : { registered: false, chord: next.shortcut, error: null };
      return {
        ok: persisted && (applied.registered || !next.enabled),
        settings: next,
        registered: applied.registered,
        error: applied.error,
      };
    },
    onSetVoiceMuted: (muted) => {
      const userDataDir = app.getPath('userData');
      const current = readCompanionSettings(userDataDir);
      const next = sanitizeCompanionSettings({ ...current, voiceMuted: muted });
      const persisted = writeCompanionSettings(userDataDir, next);
      return {
        ok: persisted,
        settings: next,
        ...(persisted ? {} : { error: 'settings.write_failed' }),
      };
    },
    onOpenInZavorth: () => {
      if (!window.isDestroyed()) {
        if (window.isMinimized()) window.restore();
        window.show();
        window.focus();
      }
    },
  });
  // Clipboard port for browser-selection capture. Inside WSL2 the host
  // clipboard image is invisible to Electron, so an empty read falls back
  // to pulling the PNG from the Windows host via PowerShell.
  const selectionClipboard: ClipboardPort = {
    availableFormats: () => clipboard.availableFormats(),
    readBuffer: (format) => clipboard.readBuffer(format),
    readText: () => clipboard.readText(),
    readHTML: () => clipboard.readHTML(),
    readRTF: () => clipboard.readRTF(),
    readBookmark: () => clipboard.readBookmark(),
    readImage: () => {
      const image = clipboard.readImage();
      if (!image.isEmpty() || !isWslEnvironment()) {
        return image;
      }
      const png = readWslWindowsClipboardImage();
      return png ? { isEmpty: () => false, toPNG: () => png } : image;
    },
    write: (data) => clipboard.write(data as Parameters<typeof clipboard.write>[0]),
    writeBuffer: (format, buffer) => clipboard.writeBuffer(format, buffer),
    clear: () => clipboard.clear(),
  };

  let companionSummonInFlight = false;
  const summonCompanionFromShortcut = async () => {
    if (!companionController) return;
    if (companionController.isVisible()) {
      companionController.hide();
      return;
    }
    if (companionSummonInFlight) return;
    companionSummonInFlight = true;
    try {
      let selectedText: string | null = null;
      try {
        selectedText = await captureBrowserSelection({
          clipboard: selectionClipboard,
          log: (message) => console.warn(`[companion-selection] ${message}`),
        });
      } catch (error) {
        console.warn(
          `[companion-selection] capture threw: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      if (!companionController) return;
      companionController.showNearCursor();
      companionController.sendEvent(COMPANION_IPC_CHANNELS.context, {
        text: selectedText ?? '',
      });
    } finally {
      companionSummonInFlight = false;
    }
  };
  companionShortcut = createCompanionShortcutController(globalShortcut, () => {
    void summonCompanionFromShortcut();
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
    registerFindInPageWindow(petOverlayWindow);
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
  ipcMain.handle(IPC_CHANNELS.WAKE_INDICATOR_GET, onWakeGet);
  ipcMain.on(IPC_CHANNELS.WAKE_INDICATOR_SET, onWakeSet);
  cleanupWakeIndicatorIpc = () => {
    ipcMain.removeHandler(IPC_CHANNELS.WAKE_INDICATOR_GET);
    ipcMain.removeListener(IPC_CHANNELS.WAKE_INDICATOR_SET, onWakeSet);
  };

  registerFindInPageWindow(window);

  let boundsSaveTimer: ReturnType<typeof setTimeout> | null = null;
  const persistCurrentBounds = () => {
    if (window.isDestroyed()) return;
    const isMaximized = window.isMaximized();
    const bounds = isMaximized ? window.getNormalBounds() : window.getBounds();
    writeWindowBounds(windowBoundsPath, {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      isMaximized,
    });
  };
  const scheduleBoundsSave = () => {
    if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
    boundsSaveTimer = setTimeout(persistCurrentBounds, 250);
  };
  window.on('resize', scheduleBoundsSave);
  window.on('move', scheduleBoundsSave);
  window.on('maximize', scheduleBoundsSave);
  window.on('unmaximize', scheduleBoundsSave);

  window.webContents.on('context-menu', (_event, params) => {
    const template: Electron.MenuItemConstructorOptions[] = [];
    if (params.misspelledWord) {
      for (const suggestion of params.dictionarySuggestions.slice(0, 5)) {
        template.push({
          label: suggestion,
          click: () => window.webContents.replaceMisspelling(suggestion),
        });
      }
      if (params.dictionarySuggestions.length > 0) {
        template.push({ type: 'separator' });
      }
      template.push({
        label: 'Add to dictionary',
        click: () => {
          window.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord);
        },
      });
      template.push({ type: 'separator' });
    }
    if (params.isEditable) {
      template.push(
        { role: 'cut', enabled: params.editFlags.canCut },
        { role: 'copy', enabled: params.editFlags.canCopy },
        { role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { role: 'selectAll', enabled: params.editFlags.canSelectAll },
      );
    } else if (params.selectionText) {
      template.push({ role: 'copy' });
    }
    if (template.length > 0) {
      Menu.buildFromTemplate(template).popup({ window });
    }
  });

  // Reveal once, on whichever signal arrives first: `ready-to-show` can
  // never fire on some Linux/VM setups, so load-finish arms a fallback.
  const revealController = createWindowRevealController(window, {
    onRevealed: () => {
      notifyLauncherWindowRevealed();
      if (initialBounds.isMaximized) {
        window.maximize();
      }
      islandController?.open();
      writeSandboxMarker(
        app.getPath('userData'),
        markerAfterSuccessfulBoot({
          fallbackActive: sandboxFallbackActive,
          reason: sandboxFallbackReason,
          appVersion: app.getVersion(),
        }),
      );
    },
  });
  window.on('ready-to-show', () => revealController.reveal());
  window.webContents.on('did-finish-load', () => revealController.scheduleFallback());
  window.on('closed', () => revealController.dispose());

  window.on('close', (event) => {
    if (boundsSaveTimer) {
      clearTimeout(boundsSaveTimer);
      boundsSaveTimer = null;
    }
    persistCurrentBounds();
    const guard = getWindowCloseGuardState(window);
    if (!guard.hasActiveTasks || !guard.confirmOnClose) return;

    const choice = dialog.showMessageBoxSync(window, {
      type: 'warning',
      buttons: ['Keep Running', 'Quit'],
      defaultId: 0,
      cancelId: 0,
      title: 'Active Tasks Running',
      message: 'Tasks are still running in Zavorth.',
      detail: 'Closing the window will interrupt active background tasks. Are you sure you want to quit?',
    });
    if (choice === 0) event.preventDefault();
    else closeQuitConfirmed = true;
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
    } catch (error: unknown) {
      console.warn('[main] Initial development-server load failed; retrying:', error);
      setTimeout(() => {
        if (!window.isDestroyed()) void window.loadURL(devServerUrl);
      }, 1000);
    }
  } else {
    await window.loadFile(distHtmlPath);
  }

  return window;
}

function disposeAllResources(): void {
  if (cleanupConversationBridge) {
    cleanupConversationBridge();
    cleanupConversationBridge = null;
  }
  cleanupRegisteredBridges();
  if (cleanupVoiceBridge) {
    cleanupVoiceBridge();
    cleanupVoiceBridge = null;
  }
  if (cleanupExternalTerminalBridge) {
    cleanupExternalTerminalBridge();
    cleanupExternalTerminalBridge = null;
  }
  if (cleanupZoomIpc) {
    cleanupZoomIpc();
    cleanupZoomIpc = null;
  }
  if (disposeRendererLifecycle) {
    disposeRendererLifecycle();
    disposeRendererLifecycle = null;
  }
  if (cleanupFindInPage) {
    cleanupFindInPage();
    cleanupFindInPage = null;
  }
  if (cleanupSurfaces) {
    cleanupSurfaces();
    cleanupSurfaces = null;
  }
  if (cleanupChatPopout) {
    cleanupChatPopout();
    cleanupChatPopout = null;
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

  // Power activity: display sleep/suspend/lock stops sleep-sensitive work
  // (voice capture) via the shared refcount; resume re-arms it. The pooled
  // remote revalidation sweep already listens to resume in the gateway
  // bridge.
  const onPowerSleep = (): void => powerActivity.notifySleep();
  const onPowerResume = (): void => powerActivity.notifyResume();
  // `display-sleep` is emitted at runtime but missing from Electron's
  // powerMonitor typings, so register through the structural minimum.
  const powerEvents = powerMonitor as unknown as {
    on(event: string, listener: () => void): void;
    removeListener(event: string, listener: () => void): void;
  };
  powerEvents.on('display-sleep', onPowerSleep);
  powerEvents.on('suspend', onPowerSleep);
  powerEvents.on('lock-screen', onPowerSleep);
  powerEvents.on('resume', onPowerResume);
  powerEvents.on('unlock-screen', onPowerResume);
  cleanupPowerListeners = () => {
    powerEvents.removeListener('display-sleep', onPowerSleep);
    powerEvents.removeListener('suspend', onPowerSleep);
    powerEvents.removeListener('lock-screen', onPowerSleep);
    powerEvents.removeListener('resume', onPowerResume);
    powerEvents.removeListener('unlock-screen', onPowerResume);
  };

  // Park boot while an update owns the tree. A wedged updater must not
  // brick the app: on timeout we proceed anyway (and log it).
  const gateOutcome = await waitForUpdateClearance(
    {
      hasLiveMarker: () => readLiveUpdateMarker(zavorthHome) !== null,
      isUpdateInFlight: () => updateInFlightRef.current,
    },
    {
      timeoutMs: 10 * 60_000,
      pollMs: 1_000,
      onWaitTick: (reason) => {
        console.warn(`[main] waiting for in-progress update to finish (gate: ${reason})`);
      },
    },
  );
  if (gateOutcome === 'timeout') {
    console.warn('[main] update gate timed out; proceeding with boot anyway.');
  }

  // Boot-failure recovery surface: retry once when the repair guard still
  // allows a soft restart; past the budget the copy escalates honestly.
  let bootAttempt = 0;
  for (;;) {
    try {
      mainWindow = await createMainWindow();
      break;
    } catch (error) {
      bootAttempt += 1;
      const decision = decideBootstrapRepair({ attempt: bootAttempt, primaryBackendAlive: false });
      console.error(`[main] window creation failed: ${error instanceof Error ? error.message : String(error)}`);
      const message = describeBootstrapFailure(null, error);
      const buttons = decision.hardReinstall ? ['Quit'] : ['Retry', 'Quit'];
      const { response } = await dialog.showMessageBox({
        type: 'error',
        buttons,
        defaultId: 0,
        cancelId: buttons.length - 1,
        title: 'Zavorth could not start',
        message: 'Zavorth could not finish starting.',
        detail: message,
      });
      if (decision.hardReinstall || response !== 0) {
        app.quit();
        return;
      }
    }
  }

  trayHandle = installTray({
    iconPath: path.join(
      app.getAppPath(),
      'assets',
      process.platform === 'win32' ? 'icon.ico' : 'icon.png',
    ),
    onOpen: () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    },
    onSettings: () => {
      dispatchDeepLink({
        kind: 'settings',
        name: null,
        params: {},
        raw: 'zavorth://settings',
      });
    },
    onCheckUpdates: () => {
      dispatchDeepLink({
        kind: 'settings',
        name: 'about',
        params: {},
        raw: 'zavorth://settings/about',
      });
    },
    onQuit: () => app.quit(),
  });

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = await createMainWindow();
    }
  });
});

let quitConfirmed = false;
let quitTeardown: QuitTeardownCoordinator | null = null;

app.on('before-quit', (event) => {
  if (quitConfirmed) {
    return;
  }

  // Async quit: confirm once when active work is at stake (tray/Cmd-Q
  // bypass the window-close guard), then run bounded teardown tasks
  // exactly once before re-entering quit for real. A dialog failure
  // fails open to quitting (legacy behavior).
  event.preventDefault();

  void (async () => {
    try {
      const guard =
        mainWindow && !mainWindow.isDestroyed()
          ? getWindowCloseGuardState(mainWindow)
          : { hasActiveTasks: false, confirmOnClose: false };

      if (!closeQuitConfirmed && guard.hasActiveTasks && guard.confirmOnClose && mainWindow && !mainWindow.isDestroyed()) {
        const { response } = await dialog.showMessageBox(mainWindow, {
          type: 'warning',
          buttons: ['Keep Running', 'Quit Anyway'],
          defaultId: 0,
          cancelId: 0,
          title: 'Active Tasks Running',
          message: 'Tasks are still running in Zavorth.',
          detail: 'Quitting now will interrupt active background tasks. Are you sure you want to quit?',
        });
        if (response === 0) {
          return;
        }
      }
    } catch (error) {
      console.warn('[main] quit confirmation failed; proceeding with quit:', error);
    }

    closeQuitConfirmed = false;
    quitConfirmed = true;

    quitTeardown ??= createQuitTeardownCoordinator(
      [
        () => {
          if (cleanupUpdateIpc) {
            cleanupUpdateIpc();
            cleanupUpdateIpc = null;
          }
        },
        () => disposeAllResources(),
        () => {
          cleanupPowerListeners?.();
          cleanupPowerListeners = null;
        },
        () => {
          trayHandle?.destroy();
          trayHandle = null;
        },
        () => appLifecycle.dispose(),
        () => {
          try {
            globalShortcut.unregisterAll();
          } catch (error) {
            console.warn('[main] Failed to unregister global shortcuts during shutdown:', error);
          }
        },
      ],
      {
        onDone: () => app.quit(),
        log: (message) => console.warn(message),
      },
    );

    await quitTeardown.begin();
  })();
});

app.on('will-quit', () => {
  trayHandle?.destroy();
  trayHandle = null;
  if (cleanupUpdateIpc) {
    cleanupUpdateIpc();
    cleanupUpdateIpc = null;
  }
  appLifecycle.dispose();
  disposeAllResources();
  try {
    globalShortcut.unregisterAll();
  } catch (error: unknown) {
    console.warn('[main] Failed to unregister global shortcuts during shutdown:', error);
  }
});

app.on('window-all-closed', () => {
  disposeAllResources();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
