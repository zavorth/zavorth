/**
 * Pure helpers for window zoom. The main process owns
 * webContents.setZoomLevel, so every path that changes zoom funnels
 * through `applyZoomLevel`: clamp, apply, notify — in that order — so
 * the settings UI can never drift from the actually-applied level.
 * Percent is the user-facing unit (100 = Chromium baseline; factor =
 * 1.2 ^ level). Shipped default is the 90% preset.
 */

export const ZOOM_CHANGED_CHANNEL = 'zavorth:zoom:changed';

const ZOOM_FACTOR_BASE = 1.2;
const MIN_ZOOM_LEVEL = -9;
const MAX_ZOOM_LEVEL = 9;

/** Half Chromium's default step; matching the shortcuts and View menu. */
export const ZOOM_STEP = 0.1;

/** Appearance 90% preset. Fresh installs + Actual Size / Ctrl+0. */
export const DEFAULT_ZOOM_LEVEL = Math.log(0.9) / Math.log(ZOOM_FACTOR_BASE);

export function clampZoomLevel(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_ZOOM_LEVEL;
  }

  return Math.min(Math.max(value, MIN_ZOOM_LEVEL), MAX_ZOOM_LEVEL);
}

export function zoomLevelToPercent(level: number): number {
  return Math.round(Math.pow(ZOOM_FACTOR_BASE, clampZoomLevel(level)) * 100);
}

export function percentToZoomLevel(percent: number): number {
  if (!Number.isFinite(percent) || percent <= 0) {
    return DEFAULT_ZOOM_LEVEL;
  }

  return clampZoomLevel(Math.log(percent / 100) / Math.log(ZOOM_FACTOR_BASE));
}

export interface ZoomWebContentsLike {
  setZoomLevel(level: number): void;
  getZoomLevel?(): number;
  send(channel: string, payload: unknown): void;
  isDestroyed?(): boolean;
  on?(event: string, listener: (...args: never[]) => void): unknown;
}

/**
 * Apply a clamped zoom level to a webContents AND notify the renderer.
 * Returns the clamped level so callers can persist it.
 */
export function applyZoomLevel(webContents: ZoomWebContentsLike, level: number): number {
  const clamped = clampZoomLevel(level);
  webContents.setZoomLevel(clamped);
  webContents.send(ZOOM_CHANGED_CHANNEL, { level: clamped, percent: zoomLevelToPercent(clamped) });
  return clamped;
}

/** True when the webContents already shows `level` (drift guard). */
export function zoomLevelMatches(webContents: ZoomWebContentsLike, level: number): boolean {
  if (typeof webContents.getZoomLevel !== 'function') {
    return false;
  }
  return Math.abs(webContents.getZoomLevel() - clampZoomLevel(level)) < 1e-9;
}

/**
 * Re-apply `level` only when the webContents drifted from it — the guard
 * that makes settle re-checks free when Chromium did not drop the zoom.
 */
export function restorePersistedZoomLevel(webContents: ZoomWebContentsLike, level: number): number {
  const clamped = clampZoomLevel(level);

  if (!zoomLevelMatches(webContents, clamped)) {
    return applyZoomLevel(webContents, clamped);
  }

  return clamped;
}

// Chromium can drop zoom on resize/minimize-restore, monitor DPI change,
// or focus loss. Linux settles with extra re-checks (see constants below).
export const ZOOM_RESIZE_REASSERT_DELAY_MS = 100;
export const ZOOM_REASSERT_SETTLE_DELAY_MS = 300;
export const ZOOM_REASSERT_MAX_SETTLE_CHECKS = 3;

export function zoomReassertWindowEvents(platform: NodeJS.Platform = process.platform): readonly string[] {
  return platform === 'linux'
    ? ['show', 'restore', 'focus', 'resize', 'move']
    : ['show', 'restore', 'focus', 'resized', 'moved'];
}

const DEBOUNCED_REASSERT_EVENTS = new Set(['resize', 'move']);

export function isDebouncedReassertEvent(
  event: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  return DEBOUNCED_REASSERT_EVENTS.has(event) || (platform === 'linux' && event === 'focus');
}

export interface ZoomWindowLike {
  on?(event: string, listener: (...args: never[]) => void): unknown;
  isDestroyed?(): boolean;
}

export function installZoomReassertOnWindowEvents(
  win: ZoomWindowLike,
  reassert: () => void,
  platform: NodeJS.Platform = process.platform,
): void {
  if (!win?.on) {
    return;
  }

  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let settleChecks = 0;

  const scheduleSettleCheck = (): void => {
    if (platform !== 'linux') {
      return;
    }

    settleChecks += 1;

    if (settleChecks > ZOOM_REASSERT_MAX_SETTLE_CHECKS) {
      return;
    }

    settleTimer = setTimeout(() => {
      if (!win.isDestroyed?.()) {
        reassert();
        scheduleSettleCheck();
      }
    }, ZOOM_REASSERT_SETTLE_DELAY_MS);
  };

  const reassertWithSettleCheck = (): void => {
    settleChecks = 0;
    reassert();
    scheduleSettleCheck();
  };

  for (const event of zoomReassertWindowEvents(platform)) {
    win.on(event, (() => {
      if (win.isDestroyed?.()) {
        return;
      }

      if (!isDebouncedReassertEvent(event, platform)) {
        if (settleTimer) clearTimeout(settleTimer);
        reassertWithSettleCheck();
        return;
      }

      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!win.isDestroyed?.()) {
          if (settleTimer) clearTimeout(settleTimer);
          reassertWithSettleCheck();
        }
      }, ZOOM_RESIZE_REASSERT_DELAY_MS);
    }) as (...args: never[]) => void);
  }
}

/**
 * Chromium persists zoom PER URL; a hash route is a distinct URL, so
 * in-page navigation applies the target route's record (host default
 * 100% when unzoomed) over the window's level. Re-assert on load and on
 * main-frame in-page navigation so the applied level never silently
 * drops across routes.
 */
export function installZoomReassertOnNavigation(
  webContents: ZoomWebContentsLike,
  reassert: () => void,
): void {
  if (!webContents?.on) {
    return;
  }

  const reassertIfAlive = (): void => {
    if (!webContents.isDestroyed?.()) {
      reassert();
    }
  };

  webContents.on('did-finish-load', reassertIfAlive as (...args: never[]) => void);
  webContents.on('did-navigate-in-page', ((_event: unknown, _url: unknown, isMainFrame: unknown) => {
    if (isMainFrame) {
      reassertIfAlive();
    }
  }) as (...args: never[]) => void);
}

/**
 * Zoom-wiring decision per window kind: chat windows keep global UI zoom;
 * self-sized overlays (pet, quick entry, wake) opt out.
 */
export const ZOOM_WINDOW_CONFIG = {
  chat: { zoom: true },
  petOverlay: { zoom: false },
  quickEntry: { zoom: false },
  wakeIndicator: { zoom: false },
} as const;

export type ZoomWindowKind = keyof typeof ZOOM_WINDOW_CONFIG;

export function zoomWiringForWindowKind(kind: string): { readonly zoom: boolean } {
  return ZOOM_WINDOW_CONFIG[kind as ZoomWindowKind] ?? ZOOM_WINDOW_CONFIG.chat;
}
