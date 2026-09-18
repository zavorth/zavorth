/**
 * HUD composer-drag geometry — where to park the window so it stays under the
 * OS cursor, including across monitors.
 *
 * Renderer PointerEvent screen coordinates are CSS pixels. Electron's
 * `screen.getCursorScreenPoint()` and `BrowserWindow` bounds are DIP. An
 * absolute grab offset sampled in main stays 1:1 across mixed-DPI displays,
 * even if the last setBounds was clamped to the previous monitor.
 */
export interface HudDragPoint {
    x: number;
    y: number;
}
export declare function createHudDragSession(): {
    begin(cursor: HudDragPoint, windowOrigin: HudDragPoint): void;
    origin(cursor: HudDragPoint): HudDragPoint | null;
    end(): void;
};
