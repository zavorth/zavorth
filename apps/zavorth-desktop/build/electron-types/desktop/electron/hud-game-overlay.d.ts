import type { EnumeratedWindow } from './window-below';
export interface GameOverlayState {
    active: boolean;
    /** The fullscreen app's name while active, '' otherwise — the renderer may
     *  surface it ("over Balatro") and the diff key needs it either way. */
    app: string;
}
export declare const INACTIVE_GAME_OVERLAY: GameOverlayState;
interface Bounds {
    x: number;
    y: number;
    width: number;
    height: number;
}
export declare const isShellWindow: (app: string) => boolean;
/** Whether `bounds` covers `display` edge-to-edge (within the DPI epsilon).
 *  Work-area coverage is deliberately not enough: a maximized window stops at
 *  the taskbar/menu bar, a fullscreen one does not — that IS the distinction. */
export declare const coversDisplay: (bounds: Bounds, display: Bounds, epsilon?: number) => boolean;
/**
 * The fullscreen app the HUD is floating over on `display`, or null.
 *
 * Front-to-back: skip every window of our own process (all Hermes windows
 * share main's pid) and the desktop shell's display-sized layers, then let the
 * FIRST window that intersects the display decide — covering it means a
 * fullscreen app, anything less means ordinary windows are on top and the
 * overlay treatment would just make the HUD illegible over a busy desktop.
 * Zero-area rows (minimized windows report those on some platforms) never
 * decide either way.
 */
export declare function detectFullscreenApp(windows: EnumeratedWindow[], selfPid: number, display: Bounds): EnumeratedWindow | null;
/**
 * The display-covering app anywhere in the stack, ignoring z-order.
 *
 * The STAY half of the hysteresis below. Front-to-back order answers "is a
 * game what I'm looking at" for ENTERING overlay mode, but it cannot answer
 * "am I still over the game" once the user clicks the HUD to type: the game
 * stops being foreground, and whatever else they had open (a terminal, an
 * editor, a browser) is suddenly above it and vetoes. The game did not go
 * anywhere, so neither should the treatment.
 */
export declare function findFullscreenAppAnywhere(windows: EnumeratedWindow[], selfPid: number, display: Bounds): EnumeratedWindow | null;
export declare const gameOverlayStateFor: (windows: EnumeratedWindow[], selfPid: number, display: Bounds, wasActive?: boolean) => GameOverlayState;
export interface HudGameOverlayWatchDeps {
    /** Front-to-back window enumeration; null when the platform cannot answer
     *  (Wayland, missing native module). Same contract as window-below's. */
    enumerate: () => Promise<EnumeratedWindow[] | null>;
    /** Bounds of the display the HUD currently sits on. */
    displayBounds: () => Bounds;
    selfPid: number;
    /** Push a CHANGED state to the HUD renderer. */
    send: (state: GameOverlayState) => void;
    intervalMs?: number;
    /** Injectable timers so tests never wait on a real clock. */
    setIntervalFn?: typeof setInterval;
    clearIntervalFn?: typeof clearInterval;
}
/**
 * Poll for fullscreen-app changes while the HUD is open. Returns the disposer;
 * idempotent, and the caller must invoke it when the HUD closes.
 *
 * Polling, not events: no OS surfaces a cross-process "a fullscreen app
 * appeared" signal to an unprivileged window, and every consumer of this class
 * of information (Discord, Steam, GeForce overlays) watches for it. The
 * interval is slow enough to be free next to the HUD's own cursor feed.
 */
export declare function startHudGameOverlayWatch({ enumerate, displayBounds, selfPid, send, intervalMs, setIntervalFn, clearIntervalFn }: HudGameOverlayWatchDeps): () => void;
export {};
