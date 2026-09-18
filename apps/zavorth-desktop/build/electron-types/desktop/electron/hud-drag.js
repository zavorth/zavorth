/**
 * HUD composer-drag geometry — where to park the window so it stays under the
 * OS cursor, including across monitors.
 *
 * Renderer PointerEvent screen coordinates are CSS pixels. Electron's
 * `screen.getCursorScreenPoint()` and `BrowserWindow` bounds are DIP. An
 * absolute grab offset sampled in main stays 1:1 across mixed-DPI displays,
 * even if the last setBounds was clamped to the previous monitor.
 */
export function createHudDragSession() {
    let offset = null;
    return {
        begin(cursor, windowOrigin) {
            offset = { x: cursor.x - windowOrigin.x, y: cursor.y - windowOrigin.y };
        },
        origin(cursor) {
            if (!offset) {
                return null;
            }
            return {
                x: Math.round(cursor.x - offset.x),
                y: Math.round(cursor.y - offset.y)
            };
        },
        end() {
            offset = null;
        }
    };
}
