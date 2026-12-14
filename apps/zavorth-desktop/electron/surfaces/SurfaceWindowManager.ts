import { app, BrowserWindow, globalShortcut, ipcMain, screen, type IpcMainInvokeEvent } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SURFACE_IPC_CHANNELS,
  type SurfaceActionDispatch,
  type SurfaceBootstrapPayload,
  type SurfaceBounds,
  type SurfaceManagedDescriptor,
  type SurfaceOpenSpec,
  type SurfaceOperationResult,
  type SurfaceActionResult,
} from '../../src/core/contracts/IpcContracts.js';
import { watchGameOverlay } from '../bridge/HudGameOverlay.js';
import { requestHudClose } from '../bridge/HudClose.js';
import { enumerateWindows } from '../bridge/WindowEnumeration.js';
import { canPlaceHudWindow, placeHudNearPointer } from './hud-placement.js';
import { registerFindInPageWindow } from '../find-in-page.js';

/** Opacity applied to HUD surfaces while a fullscreen app covers the display. */
export const HUD_DIMMED_OPACITY = 0.35;

/** Window title carried by HUD surfaces (diagnostics and accessibility). */
export const HUD_SURFACE_TITLE = 'Zavorth HUD';
import { quickEntryWindowBounds } from './quick-entry.js';
import { getCenteredIslandOverlayBounds, type IslandWindowBounds } from './island-geometry.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface SurfaceWindowFactoryDeps {
  readonly createWindow: (options: Electron.BrowserWindowConstructorOptions) => BrowserWindow;
  readonly isDev: boolean;
  readonly devServerUrl: string;
  readonly preloadPath: string;
  readonly distHtmlPath: string;
  readonly onLifecycleEvent?: (event: { id: string; phase: string }) => void;
  readonly onSurfaceAction?: (
    dispatch: SurfaceActionDispatch,
  ) => SurfaceOperationResult | Promise<SurfaceOperationResult>;
  /** Test seam: overrides the native Wayland placement gate. */
  readonly canPlaceHud?: () => boolean;
}

interface ManagedSurfaceEntry {
  readonly id: string;
  readonly type: NonNullable<SurfaceOpenSpec['type']>;
  readonly window: BrowserWindow;
  visible: boolean;
  alwaysOnTop: boolean;
  bounds: SurfaceBounds;
  payload: Readonly<Record<string, unknown>>;
}

/**
 * Owns native Electron BrowserWindow instances for F2 floating surfaces (ADR-007).
 * Never swallows errors; every IPC mutation returns ok:true only after native confirmation.
 */
export class SurfaceWindowManager {
  readonly #entries = new Map<string, ManagedSurfaceEntry>();
  readonly #deps: SurfaceWindowFactoryDeps;

  constructor(deps: SurfaceWindowFactoryDeps) {
    this.#deps = deps;
  }

  async openSurface(spec: SurfaceOpenSpec): Promise<SurfaceOperationResult<{ bounds: SurfaceBounds; alwaysOnTop: boolean }>> {
    if (!spec || typeof spec.id !== 'string' || !spec.id.trim()) {
      return { ok: false, error: 'Invalid surface id' };
    }
    const surfaceType = spec.type ?? spec.surfaceType ?? 'island';

    const existing = this.#entries.get(spec.id);
    if (existing && !existing.window.isDestroyed()) {
      const nextBounds: SurfaceBounds = {
        x: typeof spec.x === 'number' ? spec.x : existing.bounds.x,
        y: typeof spec.y === 'number' ? spec.y : existing.bounds.y,
        width: Math.max(44, Math.round(spec.width)),
        height: Math.max(32, Math.round(spec.height)),
      };
      existing.window.setBounds(nextBounds);
      if (typeof spec.alwaysOnTop === 'boolean') {
        existing.window.setAlwaysOnTop(spec.alwaysOnTop);
        existing.alwaysOnTop = existing.window.isAlwaysOnTop();
      }
      existing.window.show();
      if (existing.type === 'quick-entry') {
        existing.window.focus();
        if (!existing.window.webContents.isDestroyed()) {
          existing.window.webContents.send('zavorth:quick-entry:shown');
        }
      }
      existing.visible = existing.window.isVisible();
      existing.bounds = existing.window.getBounds();
      if (spec.payload) {
        existing.payload = { ...existing.payload, ...spec.payload };
        if (!existing.window.webContents.isDestroyed()) {
          existing.window.webContents.send(SURFACE_IPC_CHANNELS.PAYLOAD_UPDATED, {
            id: spec.id,
            type: existing.type,
            payload: existing.payload,
          });
        }
      }
      this.#deps.onLifecycleEvent?.({ id: spec.id, phase: 'shown' });
      return {
        ok: true,
        id: spec.id,
        bounds: existing.bounds,
        alwaysOnTop: existing.alwaysOnTop,
      };
    }

    try {
      const width = Math.max(44, Math.round(spec.width));
      const height = Math.max(32, Math.round(spec.height));
      // Island only: callers (e.g. zavorth-ui factory) omit x/y; without a default
      // Electron places the window at the OS-default position. Center on the
      // primary display (origin-aware) instead. Other surfaces keep OS default.
      let islandCenteredBounds: IslandWindowBounds | null = null;
      if (surfaceType === 'island' && (typeof spec.x !== 'number' || typeof spec.y !== 'number')) {
        try {
          if (typeof screen.getPrimaryDisplay === 'function') {
            islandCenteredBounds = getCenteredIslandOverlayBounds(
              screen.getPrimaryDisplay().bounds,
              width,
              height,
            );
          }
        } catch {
          islandCenteredBounds = null;
        }
      }
      const win = this.#deps.createWindow({
        ...(surfaceType === 'hud' ? { title: HUD_SURFACE_TITLE } : {}),
        width,
        height,
        ...(typeof spec.x === 'number'
          ? { x: Math.round(spec.x) }
          : islandCenteredBounds
            ? { x: islandCenteredBounds.x }
            : {}),
        ...(typeof spec.y === 'number'
          ? { y: Math.round(spec.y) }
          : islandCenteredBounds
            ? { y: islandCenteredBounds.y }
            : {}),
        frame: false,
        transparent: spec.transparent ?? true,
        ...(spec.transparent ?? true ? { backgroundColor: '#00000000' } : {}),
        hasShadow: false,
        resizable: false,
        skipTaskbar: true,
        alwaysOnTop: spec.alwaysOnTop ?? true,
        focusable: spec.focusable ?? (surfaceType === 'quick-entry' || surfaceType === 'companion' || surfaceType === 'hud'),
        show: false,
        webPreferences: {
          preload: this.#deps.preloadPath,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          webSecurity: true,
        },
      });

      const entry: ManagedSurfaceEntry = {
        id: spec.id,
        type: surfaceType,
        window: win,
        visible: false,
        alwaysOnTop: win.isAlwaysOnTop(),
        bounds: win.getBounds(),
        payload: spec.payload ? { ...spec.payload } : {},
      };
      this.#entries.set(spec.id, entry);

      win.on('focus', () => this.#deps.onLifecycleEvent?.({ id: spec.id, phase: 'focus' }));
      win.on('blur', () => {
        this.#deps.onLifecycleEvent?.({ id: spec.id, phase: 'blur' });
        if (surfaceType === 'quick-entry' && !win.isDestroyed()) {
          win.hide();
        }
      });
      win.on('hide', () => {
        entry.visible = false;
        this.#deps.onLifecycleEvent?.({ id: spec.id, phase: 'hidden' });
      });
      win.on('show', () => {
        entry.visible = true;
        this.#deps.onLifecycleEvent?.({ id: spec.id, phase: 'shown' });
      });
      win.once('closed', () => {
        this.#entries.delete(spec.id);
        this.#deps.onLifecycleEvent?.({ id: spec.id, phase: 'closed' });
      });

      const query = `?surface=${encodeURIComponent(surfaceType)}&surfaceId=${encodeURIComponent(spec.id)}`;
      if (this.#deps.isDev) {
        await win.loadURL(`${this.#deps.devServerUrl}${query}`);
      } else {
        await win.loadFile(this.#deps.distHtmlPath, {
          search: `surface=${encodeURIComponent(surfaceType)}&surfaceId=${encodeURIComponent(spec.id)}`,
        });
      }

      if (win.isDestroyed()) {
        return { ok: false, id: spec.id, error: 'Surface window destroyed before showing' };
      }

      win.show();
      entry.visible = win.isVisible();
      entry.bounds = win.getBounds();
      entry.alwaysOnTop = win.isAlwaysOnTop();

      if (surfaceType === 'hud') {
        // Overlay ask, platform-native: the strongest always-on-top level
        // this OS accepts, and every Space on macOS. No compositor IPC.
        win.setAlwaysOnTop(true, process.platform === 'darwin' ? 'floating' : 'screen-saver');
        if (process.platform === 'darwin') {
          try {
            win.setVisibleOnAllWorkspaces(true, {
              visibleOnFullScreen: true,
              skipTransformProcessType: true,
            });
          } catch {
            // Some macOS configurations do not expose Spaces to Electron.
          }
        }
      }

      return {
        ok: true,
        id: spec.id,
        bounds: entry.bounds,
        alwaysOnTop: entry.alwaysOnTop,
      };
    } catch (err) {
      this.#entries.delete(spec.id);
      return {
        ok: false,
        id: spec.id,
        error: err instanceof Error ? err.message : 'Failed to open native surface window',
      };
    }
  }

  hideSurface(id: string): SurfaceOperationResult<{ visible: boolean }> {
    const entry = this.#entries.get(id);
    if (!entry || entry.window.isDestroyed()) {
      return { ok: false, id, error: `Surface '${id}' not found` };
    }
    entry.window.hide();
    entry.visible = entry.window.isVisible();
    return { ok: true, id, visible: entry.visible };
  }

  closeSurface(id: string): SurfaceOperationResult {
    const entry = this.#entries.get(id);
    if (!entry) {
      return { ok: false, id, error: `Surface '${id}' not found` };
    }
    if (!entry.window.isDestroyed()) {
      // Graceful close: `closed` owns the map delete; a renderer ignoring
      // `close()` is destroyed after the grace period instead of orphaned.
      requestHudClose(entry.window);
    } else {
      this.#entries.delete(id);
    }
    return { ok: true, id };
  }

  updateGeometry(
    id: string,
    geometry: { width?: number; height?: number; x?: number; y?: number },
  ): SurfaceOperationResult<{ bounds: SurfaceBounds }> {
    const entry = this.#entries.get(id);
    if (!entry || entry.window.isDestroyed()) {
      return { ok: false, id, error: `Surface '${id}' not found` };
    }
    const current = entry.window.getBounds();
    const nextBounds: SurfaceBounds = {
      x: typeof geometry.x === 'number' ? Math.round(geometry.x) : current.x,
      y: typeof geometry.y === 'number' ? Math.round(geometry.y) : current.y,
      width: typeof geometry.width === 'number' ? Math.max(44, Math.round(geometry.width)) : current.width,
      height: typeof geometry.height === 'number' ? Math.max(32, Math.round(geometry.height)) : current.height,
    };
    entry.window.setBounds(nextBounds);
    entry.bounds = entry.window.getBounds();
    return { ok: true, id, bounds: entry.bounds };
  }

  setAlwaysOnTop(id: string, alwaysOnTop: boolean): SurfaceOperationResult<{ alwaysOnTop: boolean }> {
    const entry = this.#entries.get(id);
    if (!entry || entry.window.isDestroyed()) {
      return { ok: false, id, error: `Surface '${id}' not found` };
    }
    entry.window.setAlwaysOnTop(alwaysOnTop);
    entry.alwaysOnTop = entry.window.isAlwaysOnTop();
    return { ok: true, id, alwaysOnTop: entry.alwaysOnTop };
  }

  focusSurface(id: string): SurfaceOperationResult {
    const entry = this.#entries.get(id);
    if (!entry || entry.window.isDestroyed()) {
      return { ok: false, id, error: `Surface '${id}' not found` };
    }
    entry.window.focus();
    return { ok: true, id };
  }

  getBootstrap(webContentsId: number, surfaceId?: string): SurfaceBootstrapPayload | null {
    for (const entry of this.#entries.values()) {
      if (!entry.window.isDestroyed() && entry.window.webContents.id === webContentsId) {
        return { id: entry.id, type: entry.type, payload: { ...entry.payload } };
      }
    }
    if (surfaceId) {
      const byId = this.#entries.get(surfaceId);
      if (byId && !byId.window.isDestroyed()) {
        return { id: byId.id, type: byId.type, payload: { ...byId.payload } };
      }
    }
    return null;
  }

  updatePayload(id: string, payload: Readonly<Record<string, unknown>>): SurfaceOperationResult {
    const entry = this.#entries.get(id);
    if (!entry || entry.window.isDestroyed()) {
      return { ok: false, id, error: `Surface '${id}' not found` };
    }
    entry.payload = { ...entry.payload, ...payload };
    if (!entry.window.webContents.isDestroyed()) {
      entry.window.webContents.send(SURFACE_IPC_CHANNELS.PAYLOAD_UPDATED, {
        id: entry.id,
        type: entry.type,
        payload: entry.payload,
      });
    }
    return { ok: true, id };
  }

  async dispatchAction(dispatch: SurfaceActionDispatch): Promise<SurfaceOperationResult> {
    if (!dispatch || !dispatch.id || !dispatch.requestId || !dispatch.action) {
      return { ok: false, error: 'Invalid surface action dispatch' };
    }
    if (!this.#deps.onSurfaceAction) {
      return { ok: false, id: dispatch.id, error: 'No surface action consumer is registered' };
    }
    try {
      return await this.#deps.onSurfaceAction(dispatch);
    } catch {
      return { ok: false, id: dispatch.id, error: 'Surface action consumer failed' };
    }
  }

  listSurfaces(): readonly SurfaceManagedDescriptor[] {
    const list: SurfaceManagedDescriptor[] = [];
    for (const entry of this.#entries.values()) {
      if (entry.window.isDestroyed()) continue;
      list.push({
        id: entry.id,
        type: entry.type,
        visible: entry.window.isVisible(),
        alwaysOnTop: entry.window.isAlwaysOnTop(),
        bounds: entry.window.getBounds(),
        focused: entry.window.isFocused(),
      });
    }
    return list;
  }

  async toggleQuickEntryWindow(): Promise<SurfaceOperationResult> {
    const existing = this.#entries.get('surface-quick-entry');
    if (existing && !existing.window.isDestroyed() && existing.window.isVisible()) {
      return this.hideSurface('surface-quick-entry');
    }
    const workArea =
      typeof screen.getCursorScreenPoint === 'function' &&
      typeof screen.getDisplayNearestPoint === 'function'
        ? screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
        : screen.getPrimaryDisplay().workArea;
    const { width, height, x, y } = quickEntryWindowBounds(workArea);
    return this.openSurface({
      id: 'surface-quick-entry',
      type: 'quick-entry',
      x,
      y,
      width,
      height,
      transparent: true,
      alwaysOnTop: true,
      focusable: true,
    });
  }

  /** Dim (or undim) every live HUD surface while a fullscreen app is up. */
  setHudDimmed(dimmed: boolean): void {
    for (const entry of this.#entries.values()) {
      if (entry.type === 'hud' && !entry.window.isDestroyed()) {
        entry.window.setOpacity(dimmed ? HUD_DIMMED_OPACITY : 1);
      }
    }
  }

  /**
   * Park the first live HUD surface near the pointer (Ctrl+Shift+G).
   * No-op where the compositor owns window coordinates (native Wayland).
   * Placement uses `setBounds` with unchanged size: `setPosition` alone
   * can grow transparent frameless windows on Windows.
   */
  snapHudToPointer(): boolean {
    const canPlace = this.#deps.canPlaceHud?.() ?? canPlaceHudWindow();

    if (!canPlace) {
      return false;
    }

    const entry = [...this.#entries.values()].find(
      (candidate) => candidate.type === 'hud' && !candidate.window.isDestroyed(),
    );

    if (!entry) {
      return false;
    }

    const win = entry.window;
    const pointer = screen.getCursorScreenPoint();
    const bounds = win.getBounds();
    const display = screen.getDisplayNearestPoint(pointer);
    const workArea = display?.workArea ?? bounds;
    const placement = placeHudNearPointer({
      pointer,
      size: { width: bounds.width, height: bounds.height },
      workArea,
    });

    win.setBounds({ x: placement.x, y: placement.y, width: bounds.width, height: bounds.height });
    entry.bounds = win.getBounds();
    return true;
  }

  disposeAll(): void {
    for (const entry of this.#entries.values()) {
      if (!entry.window.isDestroyed()) {
        requestHudClose(entry.window);
      }
    }
    // Entries still alive after the grace destroy fire `closed`, which
    // deletes them; clear now so a re-dispose cannot double-close.
    this.#entries.clear();
  }
}

export function registerSurfaceWindowHandlers(
  mainWindow: BrowserWindow,
  options: { isDev: boolean; devServerUrl: string },
): { manager: SurfaceWindowManager; cleanup: () => void } {
  const bundledPreload = path.join(__dirname, 'preload.cjs');
  const bundledDistHtml = path.join(__dirname, '../dist/index.html');
  const pendingActions = new Map<string, (result: SurfaceOperationResult) => void>();
  const manager = new SurfaceWindowManager({
    createWindow: (winOpts) => {
      const win = new BrowserWindow(winOpts);
      // Find-in-page is window-scoped in main (per-webContents sessions);
      // surface windows get the same registration as the main window.
      registerFindInPageWindow(win);
      return win;
    },
    isDev: options.isDev,
    devServerUrl: options.devServerUrl,
    preloadPath: fs.existsSync(bundledPreload) ? bundledPreload : path.join(__dirname, '../preload.cjs'),
    distHtmlPath: fs.existsSync(bundledDistHtml) ? bundledDistHtml : path.join(__dirname, '../../dist/index.html'),
    onLifecycleEvent: (evt) => {
      if (!mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
        mainWindow.webContents.send(SURFACE_IPC_CHANNELS.LIFECYCLE, evt);
      }
    },
    onSurfaceAction: (dispatch) => {
      if (mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) {
        return { ok: false, id: dispatch.id, error: 'The main workspace is unavailable' };
      }
      return new Promise<SurfaceOperationResult>((resolve) => {
        const timeout = setTimeout(() => {
          pendingActions.delete(dispatch.requestId);
          resolve({ ok: false, id: dispatch.id, error: 'Surface action acknowledgement timed out' });
        }, 30_000);
        if (typeof (timeout as { unref?: () => void }).unref === 'function') {
          (timeout as { unref: () => void }).unref();
        }
        pendingActions.set(dispatch.requestId, (result) => {
          clearTimeout(timeout);
          resolve(result);
        });
        mainWindow.webContents.send(SURFACE_IPC_CHANNELS.ACTION_EVENT, dispatch);
      });
    },
  });

  // HUD snap chord: one process-global registration, released with the
  // handler set. The callback no-ops when no HUD surface is live.
  const HUD_SNAP_ACCELERATOR = 'CommandOrControl+Shift+G';
  let hudSnapRegistered = false;
  try {
    if (!globalShortcut.isRegistered(HUD_SNAP_ACCELERATOR)) {
      hudSnapRegistered = globalShortcut.register(HUD_SNAP_ACCELERATOR, () => {
        manager.snapHudToPointer();
      });
    }
  } catch {
    hudSnapRegistered = false;
  }
  if (!hudSnapRegistered) {
    console.warn(`[hud] snap shortcut ${HUD_SNAP_ACCELERATOR} is unavailable; another app may own it`);
  }

  ipcMain.handle(SURFACE_IPC_CHANNELS.ACTION_RESULT, (_event, acknowledgement: SurfaceActionResult) => {
    const resolve = pendingActions.get(acknowledgement.requestId);
    if (!resolve) return { ok: false, error: 'Unknown or expired surface action' };
    pendingActions.delete(acknowledgement.requestId);
    resolve(acknowledgement.result);
    return { ok: true };
  });

  ipcMain.handle(SURFACE_IPC_CHANNELS.OPEN, (_event: IpcMainInvokeEvent, spec: SurfaceOpenSpec) =>
    manager.openSurface(spec),
  );
  ipcMain.handle(SURFACE_IPC_CHANNELS.HIDE, (_event: IpcMainInvokeEvent, payload: { id: string }) =>
    manager.hideSurface(payload.id),
  );
  ipcMain.handle(SURFACE_IPC_CHANNELS.CLOSE, (_event: IpcMainInvokeEvent, payload: { id: string }) =>
    manager.closeSurface(payload.id),
  );
  ipcMain.handle(
    SURFACE_IPC_CHANNELS.UPDATE_GEOMETRY,
    (_event: IpcMainInvokeEvent, payload: { id: string; geometry: { width?: number; height?: number; x?: number; y?: number } }) =>
      manager.updateGeometry(payload.id, payload.geometry),
  );
  ipcMain.handle(
    SURFACE_IPC_CHANNELS.SET_ALWAYS_ON_TOP,
    (_event: IpcMainInvokeEvent, payload: { id: string; alwaysOnTop: boolean }) =>
      manager.setAlwaysOnTop(payload.id, payload.alwaysOnTop),
  );
  ipcMain.handle(SURFACE_IPC_CHANNELS.FOCUS, (_event: IpcMainInvokeEvent, payload: { id: string }) =>
    manager.focusSurface(payload.id),
  );
  ipcMain.handle(SURFACE_IPC_CHANNELS.LIST, () => manager.listSurfaces());
  ipcMain.handle(
    SURFACE_IPC_CHANNELS.GET_BOOTSTRAP,
    (event: IpcMainInvokeEvent, payload?: { id?: string }) =>
      manager.getBootstrap(event.sender.id, payload?.id),
  );
  ipcMain.handle(
    SURFACE_IPC_CHANNELS.UPDATE_PAYLOAD,
    (_event: IpcMainInvokeEvent, payload: { id: string; payload: Readonly<Record<string, unknown>> }) =>
      manager.updatePayload(payload.id, payload.payload ?? {}),
  );
  ipcMain.handle(
    SURFACE_IPC_CHANNELS.ACTION,
    (_event: IpcMainInvokeEvent, dispatch: SurfaceActionDispatch) =>
      manager.dispatchAction(dispatch),
  );

  // Game-overlay watch: dim HUD surfaces while a fullscreen app covers the
  // primary display. Enumeration failure gives the watch up silently
  // (two consecutive failures), never a broken surface manager.
  const stopGameOverlayWatch = watchGameOverlay({
    enumerate: () => enumerateWindows({ getAppPath: () => app.getAppPath() }),
    display: () => screen.getPrimaryDisplay().bounds,
    onStateChange: (state) => manager.setHudDimmed(state === 'dimmed'),
    log: (message) => console.warn(message),
  });

  return {
    manager,
    cleanup: () => {
      stopGameOverlayWatch();
      ipcMain.removeHandler(SURFACE_IPC_CHANNELS.ACTION_RESULT);
      for (const resolve of pendingActions.values()) {
        resolve({ ok: false, error: 'Surface window manager is shutting down' });
      }
      pendingActions.clear();
      ipcMain.removeHandler(SURFACE_IPC_CHANNELS.OPEN);
      ipcMain.removeHandler(SURFACE_IPC_CHANNELS.HIDE);
      ipcMain.removeHandler(SURFACE_IPC_CHANNELS.CLOSE);
      ipcMain.removeHandler(SURFACE_IPC_CHANNELS.UPDATE_GEOMETRY);
      ipcMain.removeHandler(SURFACE_IPC_CHANNELS.SET_ALWAYS_ON_TOP);
      ipcMain.removeHandler(SURFACE_IPC_CHANNELS.FOCUS);
      ipcMain.removeHandler(SURFACE_IPC_CHANNELS.LIST);
      ipcMain.removeHandler(SURFACE_IPC_CHANNELS.GET_BOOTSTRAP);
      ipcMain.removeHandler(SURFACE_IPC_CHANNELS.UPDATE_PAYLOAD);
      ipcMain.removeHandler(SURFACE_IPC_CHANNELS.ACTION);
      if (hudSnapRegistered) {
        globalShortcut.unregister(HUD_SNAP_ACCELERATOR);
        hudSnapRegistered = false;
      }
      manager.disposeAll();
    },
  };
}
