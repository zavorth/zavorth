/**
 * Pure fullscreen/game-overlay decisions for the HUD.
 *
 * When a fullscreen app covers the display, the HUD should dim instead of
 * floating over the game. These functions decide coverage and the dim
 * state with hysteresis; window enumeration is injected. There is no
 * enumeration provider in the new desktop yet, so no polling is wired —
 * the decisions are ported and tested ahead of a provider + consumer.
 */

export interface EnumeratedWindow {
  readonly bounds: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly appName?: string;
  readonly bundleId?: string;
  readonly pid?: number;
}

export interface DisplayBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Shell apps are never treated as the fullscreen game that dims the HUD. */
const SHELL_APP_NAMES = new Set([
  'explorer.exe',
  'dwm.exe',
  'winlogon.exe',
  'startmenuexperiencehost.exe',
  'searchhost.exe',
  'shellexperiencehost.exe',
  'textinputhost.exe',
  'finder',
  'dock',
  'windowserver',
  'gnome-shell',
  'kwin_wayland',
  'kwin_x11',
]);

export function isShellWindow(window: EnumeratedWindow): boolean {
  const name = (window.appName ?? '').trim().toLowerCase();
  const bundle = (window.bundleId ?? '').trim().toLowerCase();

  if (SHELL_APP_NAMES.has(name) || SHELL_APP_NAMES.has(bundle)) {
    return true;
  }

  return bundle.includes('finder') || bundle.includes('gnome-shell');
}

/** True when `windowBounds` covers `display` within a 2px epsilon. */
export function coversDisplay(windowBounds: EnumeratedWindow['bounds'], display: DisplayBounds): boolean {
  const EPSILON = 2;

  return (
    windowBounds.x <= display.x + EPSILON &&
    windowBounds.y <= display.y + EPSILON &&
    windowBounds.x + windowBounds.width >= display.x + display.width - EPSILON &&
    windowBounds.y + windowBounds.height >= display.y + display.height - EPSILON
  );
}

/** First (front-to-back) non-shell window covering the display, if any. */
export function detectFullscreenApp(
  windows: readonly EnumeratedWindow[],
  display: DisplayBounds,
): EnumeratedWindow | null {
  for (const candidate of windows) {
    if (!isShellWindow(candidate) && coversDisplay(candidate.bounds, display)) {
      return candidate;
    }
  }

  return null;
}

/** Anywhere-scan variant: the covering window anywhere in the stack. */
export function detectFullscreenAppAnywhere(
  windows: readonly EnumeratedWindow[],
  display: DisplayBounds,
): EnumeratedWindow | null {
  const covering = windows.filter((candidate) => coversDisplay(candidate.bounds, display));

  for (const candidate of covering) {
    if (!isShellWindow(candidate)) {
      return candidate;
    }
  }

  return null;
}

export type GameOverlayState = 'visible' | 'dimmed';

/** Instantaneous decision: dimmed exactly while a fullscreen app covers the display. */
export function gameOverlayStateFor(
  previous: GameOverlayState,
  fullscreenApp: EnumeratedWindow | null,
): GameOverlayState {
  void previous;
  return fullscreenApp ? 'dimmed' : 'visible';
}

export interface GameOverlayWatchDeps {
  readonly enumerate: () => Promise<readonly EnumeratedWindow[]>;
  readonly display: () => DisplayBounds;
  readonly onStateChange: (state: GameOverlayState, fullscreenApp: EnumeratedWindow | null) => void;
  readonly pollMs?: number;
  readonly maxConsecutiveFailures?: number;
  readonly setTimer?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  readonly clearTimer?: (timer: ReturnType<typeof setTimeout>) => void;
  readonly log?: (message: string) => void;
}

export const GAME_OVERLAY_POLL_MS = 1500;

/** Consecutive clear polls required before undimming (hysteresis). */
export const GAME_OVERLAY_CLEAR_POLLS_TO_UNDIM = 2;

/**
 * Poll enumeration and publish only state changes. Undimming requires
 * `GAME_OVERLAY_CLEAR_POLLS_TO_UNDIM` consecutive clear polls so one
 * transient enumeration miss cannot flash the HUD over the game. Gives
 * up after two consecutive enumeration failures.
 */
export function watchGameOverlay(deps: GameOverlayWatchDeps): () => void {
  const pollMs = deps.pollMs ?? GAME_OVERLAY_POLL_MS;
  const maxFailures = deps.maxConsecutiveFailures ?? 2;
  const setTimer = deps.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
  const clearTimer = deps.clearTimer ?? ((timer) => clearTimeout(timer));
  const log = deps.log ?? (() => undefined);

  let disposed = false;
  let inFlight = false;
  let failures = 0;
  let clearStreak = 0;
  let state: GameOverlayState = 'visible';
  let timer: ReturnType<typeof setTimeout> | null = null;

  const stop = (): void => {
    disposed = true;
    if (timer) {
      clearTimer(timer);
      timer = null;
    }
  };

  const tick = async (): Promise<void> => {
    if (disposed || inFlight) {
      return;
    }

    inFlight = true;

    try {
      const windows = await deps.enumerate();
      failures = 0;

      if (disposed) {
        return;
      }

      const fullscreenApp = detectFullscreenApp(windows, deps.display());

      if (fullscreenApp) {
        clearStreak = 0;
      } else {
        clearStreak += 1;
      }

      const candidate = gameOverlayStateFor(state, fullscreenApp);
      const next =
        candidate === 'visible' && state === 'dimmed' && clearStreak < GAME_OVERLAY_CLEAR_POLLS_TO_UNDIM
          ? 'dimmed'
          : candidate;

      if (next !== state) {
        state = next;
        deps.onStateChange(state, fullscreenApp);
      }
    } catch (error) {
      failures += 1;
      log(`[hud] fullscreen enumeration failed (${failures}): ${error instanceof Error ? error.message : String(error)}`);

      if (failures >= maxFailures) {
        stop();
        return;
      }
    } finally {
      inFlight = false;
    }

    if (!disposed) {
      timer = setTimer(() => void tick(), pollMs);
    }
  };

  timer = setTimer(() => void tick(), pollMs);

  return stop;
}
