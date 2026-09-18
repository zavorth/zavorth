export declare const HUD_WIDTH = 620;
export declare const HUD_HEIGHT = 320;
export declare const HUD_BOTTOM_MARGIN = 72;
export interface HudWorkArea {
    height: number;
    width: number;
    x: number;
    y: number;
}
/** Display-aware default bounds used to spawn and recover the HUD layout. */
export declare function defaultHudBounds(area?: HudWorkArea): {
    height: number;
    width: number;
    x?: number;
    y?: number;
};
export interface HudBoundsWindow {
    isDestroyed(): boolean;
    isResizable(): boolean;
    setBounds(bounds: {
        height: number;
        width: number;
        x?: number;
        y?: number;
    }): void;
    setResizable(resizable: boolean): void;
}
export interface HudResizeBounds {
    height: number;
    width: number;
    x: number;
    y: number;
}
/** Validate renderer-provided resize geometry before it reaches native APIs. */
export declare function normalizeHudResizeBounds(value: unknown): HudResizeBounds | null;
/**
 * Apply recovery bounds. The HUD is created non-resizable (a transparent
 * frameless window must not expose a system resize hot-zone), which on
 * Windows/Linux also blocks programmatic setBounds sizing — flip it on
 * briefly, same as the corner-resize IPC.
 *
 * On native Wayland the compositor ignores the position half of setBounds
 * (clients cannot place themselves). Size still applies, which is what
 * unsticks the tall/narrow persisted geometry from #87055.
 */
export declare function applyHudResetBounds(win: HudBoundsWindow, bounds: {
    height: number;
    width: number;
    x?: number;
    y?: number;
}): boolean;
