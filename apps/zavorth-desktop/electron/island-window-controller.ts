import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, screen, globalShortcut } from 'electron';
import {
  islandStableWindowBounds,
  selectIslandDisplay,
  islandAcceptsCursor,
  islandHitTest,
  type IslandMode,
  type IslandRect,
} from './island-geometry.js';
import {
  ISLAND_HOTKEY_REGISTRY,
  readIslandHotkeyOverrides,
  resolveHotkeyCombos,
  type IslandHotkeyAction,
  type IslandHotkeyOverrides,
} from './island-hotkeys.js';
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
  /** In-memory combo overrides per named action; the persisted
   * `island-hotkeys.json` (userData) wins over these when both exist. */
  hotkeyOverrides?: IslandHotkeyOverrides;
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
  hotkeyOverrides,
}: IslandWindowControllerOptions) {
  let window: BrowserWindow | null = null;
  let mode: IslandMode = 'strip';
  let openedViaHover = false;
  let cursorPollTimer: NodeJS.Timeout | null = null;
  let collapseTimer: NodeJS.Timeout | null = null;
  let lastAcceptsCursor: boolean = false;
  let currentIslandRect: IslandRect = { x: 210, y: 0, w: 300, h: 36 };
  const registeredHotkeys: string[] = [];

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
    window.setBounds(islandStableWindowBounds(selectedDisplay()));
  };

  const sendMode = () => {
    if (!window || window.isDestroyed()) return;
    window.webContents.send('zavorth:island:mode', mode);
  };

  const setMode = (nextMode: IslandMode, hover: boolean = false) => {
    if (mode === nextMode) return;
    mode = nextMode;
    openedViaHover = hover;

    if (!window || window.isDestroyed()) return;

    if (mode === 'panel' || mode === 'pinned') {
      window.setIgnoreMouseEvents(false);
      window.setAlwaysOnTop(true, isMac ? 'floating' : 'screen-saver');
      window.moveTop();
      window.show();
      window.focus();
    } else {
      window.setIgnoreMouseEvents(true, { forward: true });
      window.setAlwaysOnTop(true, isMac ? 'floating' : 'screen-saver');
    }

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

      const accepts = islandHitTest(mode, bounds.width, relX, relY);

      if (accepts !== lastAcceptsCursor) {
        lastAcceptsCursor = accepts;
        try {
          window.webContents.send('zavorth:island:hover', accepts);

          if (accepts) {
            window.setIgnoreMouseEvents(false);
            if (collapseTimer) {
              clearTimeout(collapseTimer);
              collapseTimer = null;
            }
            if (mode === 'strip') {
              setMode('panel', true);
            }
          } else {
            if (mode === 'strip') {
              window.setIgnoreMouseEvents(true, { forward: true });
            }
            // Auto-collapse after brief delay if opened via hover and not pinned
            if (mode === 'panel' && openedViaHover) {
              if (collapseTimer) clearTimeout(collapseTimer);
              collapseTimer = setTimeout(() => {
                if (!lastAcceptsCursor && mode === 'panel' && openedViaHover) {
                  setMode('strip', false);
                }
              }, 400);
            }
          }
        } catch {
          // Window may be transitioning
        }
      }
    }, 20);
  };

  const spawn = () => {
    if (window && !window.isDestroyed()) {
      window.showInactive();
      window.moveTop();
      return window;
    }

    const initialBounds = islandStableWindowBounds(selectedDisplay());

    window = new BrowserWindow({
      ...initialBounds,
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
      webPreferences: {
        backgroundThrottling: false,
        contextIsolation: true,
        devTools: true,
        nodeIntegration: false,
        preload: preloadPath,
        sandbox: true,
      },
    });

    window.setAlwaysOnTop(true, isMac ? 'floating' : 'screen-saver');
    window.setHiddenInMissionControl?.(isMac);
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

    let revealed = false;
    const reveal = () => {
      if (revealed || !window || window.isDestroyed()) return;
      revealed = true;
      window.setAlwaysOnTop(true, isMac ? 'floating' : 'screen-saver');
      window.showInactive();
      window.moveTop();
      reposition();
      startCursorPoll();
    };

    window.once('ready-to-show', reveal);
    setTimeout(reveal, 500);

    const toggle = () => {
      if (!window || window.isDestroyed()) return;
      if (mode === 'strip') {
        setMode('panel', false);
      } else {
        setMode('strip', false);
      }
    };

    // HOTKEY REGISTRY — every named island action maps to its handler here,
    // with candidate combos resolved by `island-hotkeys.ts`: the persisted
    // user override (userData/island-hotkeys.json) first, then the built-in
    // fallbacks, deduped preserving first occurrence. The legacy `hotkey`
    // option keeps its head-of-list slot for the toggle action when a caller
    // injects a combo the registry doesn't already list.
    const hotkeyHandlers: Record<IslandHotkeyAction, () => void> = {
      'island.toggle': toggle,
    };

    const overrides: IslandHotkeyOverrides = {
      ...hotkeyOverrides,
      ...readIslandHotkeyOverrides(app.getPath('userData')),
    };

    for (const action of Object.keys(ISLAND_HOTKEY_REGISTRY) as IslandHotkeyAction[]) {
      const combos = resolveHotkeyCombos(action, overrides);
      const candidates =
        action === 'island.toggle' && hotkey && !combos.includes(hotkey)
          ? [hotkey, ...combos]
          : combos;

      for (const hk of [...new Set(candidates)]) {
        try {
          const ok = globalShortcut.register(hk, hotkeyHandlers[action]);
          if (ok) {
            registeredHotkeys.push(hk);
          }
          log(`Island global shortcut '${hk}' registered: ${ok}`);
        } catch (err) {
          log(`Failed to register global island shortcut '${hk}': ${String(err)}`);
        }
      }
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
    setMode('pinned', false);
    if (!window || window.isDestroyed()) return;
    window.webContents.send('zavorth:island:hitl-request', request);
  };

  const destroy = () => {
    if (cursorPollTimer) {
      clearInterval(cursorPollTimer);
      cursorPollTimer = null;
    }
    if (collapseTimer) {
      clearTimeout(collapseTimer);
      collapseTimer = null;
    }
    for (const hk of registeredHotkeys) {
      try {
        globalShortcut.unregister(hk);
      } catch {
        // Ignored
      }
    }
    registeredHotkeys.length = 0;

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
