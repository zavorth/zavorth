/**
 * Pure geometry helpers for window-state.json — restoring the main window's
 * size, position, and maximized flag across launches. Side-effect-free so the
 * part that actually matters (rejecting garbage + off-screen bounds) is
 * unit-testable without booting Electron; main.ts owns the file I/O and the
 * live `screen` displays.
 */
declare const DEFAULT_WIDTH = 1220;
declare const DEFAULT_HEIGHT = 800;
declare const MIN_WIDTH = 400;
declare const MIN_HEIGHT = 620;
declare const MIN_VISIBLE = 48;
interface SanitizedWindowState {
    width: number;
    height: number;
    isMaximized: boolean;
    x?: number;
    y?: number;
}
declare function sanitizeWindowState(raw?: any): SanitizedWindowState | null;
declare function onScreen(bounds: any, displays: any): boolean;
interface WindowOptions {
    width: number;
    height: number;
    x?: number;
    y?: number;
}
declare function computeWindowOptions(state: any, displays: any): WindowOptions;
declare function debounce(fn: any, delayMs: any): {
    (): void;
    flush(): void;
};
declare const GEOMETRY_EVENTS: string[];
declare function bindGeometryPersistence(win: any, schedule: any): void;
export { bindGeometryPersistence, computeWindowOptions, debounce, DEFAULT_HEIGHT, DEFAULT_WIDTH, GEOMETRY_EVENTS, MIN_HEIGHT, MIN_VISIBLE, MIN_WIDTH, onScreen, sanitizeWindowState };
