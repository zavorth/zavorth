import { pathToFileURL } from 'node:url';
import { BrowserWindow, screen, globalShortcut, type IpcMainEvent } from 'electron';
import {
  islandWindowBounds,
  selectIslandDisplay,
  islandAcceptsCursor,
  type IslandMode,
  type IslandRect,
} from './island-geometry.js';
import { installWindowRendererLifecycle } from './window-renderer-lifecycle.js';

export interface IslandWindowControllerOptions {
  devServer?: string;
  isMac: boolean;
  loadWindowUrl: (window: BrowserWindow, url: string, label: string) => void;
  log: (message: string) => void;
  preloadPath: string;
  rendererIndex: () => string;
  wireWindow: (window: BrowserWindow) => void;
  hotkey?: string;
}

export interface HitlApprovalRequest {
  id: string;
  title: string;
  diffSnippet?: string;
  command?: string;
  dangerLevel: 'low' | 'medium' | 'high';
}

export function createIslandWindowController({
  devServer,
  isMac,
  loadWindowUrl,
  log,
  preloadPath,
  rendererIndex,
  wireWindow,
  hotkey = 'CommandOrControl+Shift+Space',
}: IslandWindowControllerOptions) {
  let window: BrowserWindow | null = null;
  let mode: IslandMode = 'strip';
  let cursorPollTimer: NodeJS.Timeout | null = null;
  let lastAcceptsCursor: boolean = false;
  let currentIslandRect: IslandRect = { x: 0, y: 0, w: 240, h: 6 };

  const url = () => {
    if (devServer) {
      return `${devServer.endsWith('/') ? devServer.slice(0, -1) : devServer}/?win=island#/`;
    }
    return `${pathToFileURL(rendererIndex()).toString()}?win=island#/`;
  };

  const selectedDisplay = () =>
    selectIslandDisplay(screen.getAllDisplays(), screen.getPrimaryDisplay());

  const reposition = () => {
    if (!window || window.isDestroyed()) return;
    const isExpanded = mode === 'panel' || mode === 'pinned';
    window.setBounds(islandWindowBounds(selectedDisplay(), isExpanded));
  };

  const sendMode = () => {
    if (!window || window.isDestroyed()) return;
    window.webContents.send('zavorth:island:mode', mode);
  };

  const setMode = (nextMode: IslandMode) => {
    if (mode === nextMode) return;
    mode = nextMode;
    reposition();
    sendMode();
  };

  const startCursorPoll = () => {
    if (cursorPollTimer) clearInterval(cursorPollTimer);

    cursorPollTimer = setInterval(() => {
      if (!window || window.isDestroyed() || !window.isVisible()) return;

      const cursor = screen.getCursorScreenPoint();
      const bounds = window.getBounds();
      const relX = cursor.x - bounds.x;
      const relY = cursor.y - bounds.y;

      const accepts = islandAcceptsCursor(currentIslandRect, relX, relY);

      if (accepts !== lastAcceptsCursor) {
        lastAcceptsCursor = accepts;
        try {
          window.setIgnoreMouseEvents(!accepts, { forward: true });
          window.webContents.send('zavorth:island:hover', accepts);

          // Auto-expand on hover if not pinned
          if (accepts && mode === 'strip') {
            setMode('panel');
          } else if (!accepts && mode === 'panel') {
            // Collapse after brief delay when cursor leaves
            setTimeout(() => {
              if (!lastAcceptsCursor && mode === 'panel') {
                setMode('strip');
              }
            }, 450);
          }
        } catch {
          // Window may be transitioning
        }
      }
    }, 16);
  };

  const spawn = () => {
    if (window && !window.isDestroyed()) {
      window.showInactive();
      return window;
    }

    const initialBounds = islandWindowBounds(selectedDisplay(), false);

    window = new BrowserWindow({
      ...initialBounds,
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
      skipTaskbar: true,
      transparent: true,
      type: 'panel',
      webPreferences: {
        backgroundThrottling: false,
        contextIsolation: true,
        devTools: true,
        nodeIntegration: false,
        preload: preloadPath,
        sandbox: true,
      },
    });

    window.setAlwaysOnTop(true, 'floating');
    window.setHiddenInMissionControl?.(true);
    window.setIgnoreMouseEvents(true, { forward: true });

    try {
      window.setVisibleOnAllWorkspaces(true, {
        skipTransformProcessType: true,
        visibleOnFullScreen: true,
      });
    } catch {
      // Best-effort for older OS / compositor environments
    }

    wireWindow(window);
    installWindowRendererLifecycle(window, { kind: 'island', callbacks: { log } });

    loadWindowUrl(window, url(), 'island');

    window.once('ready-to-show', () => {
      if (!window || window.isDestroyed()) return;
      window.showInactive();
      reposition();
      startCursorPoll();
    });

    // Register global hotkey
    try {
      globalShortcut.register(hotkey, () => {
        if (!window || window.isDestroyed()) return;
        if (mode === 'strip') {
          setMode('panel');
        } else {
          setMode('strip');
        }
      });
    } catch (err) {
      log(`Failed to register global island shortcut: ${String(err)}`);
    }

    return window;
  };

  const updateIslandRect = (rect: IslandRect) => {
    currentIslandRect = rect;
  };

  const setSwarmCount = (count: number) => {
    if (!window || window.isDestroyed()) return;
    window.webContents.send('zavorth:island:swarm-count', count);
  };

  const requestHitlApproval = (request: HitlApprovalRequest) => {
    setMode('pinned');
    if (!window || window.isDestroyed()) return;
    window.webContents.send('zavorth:island:hitl-request', request);
  };

  const destroy = () => {
    if (cursorPollTimer) {
      clearInterval(cursorPollTimer);
      cursorPollTimer = null;
    }
    try {
      globalShortcut.unregister(hotkey);
    } catch {
      // Ignored
    }
    if (window && !window.isDestroyed()) {
      window.destroy();
      window = null;
    }
  };

  return {
    spawn,
    reposition,
    setMode,
    getMode: () => mode,
    updateIslandRect,
    setSwarmCount,
    requestHitlApproval,
    destroy,
    getWindow: () => window,
  };
}
