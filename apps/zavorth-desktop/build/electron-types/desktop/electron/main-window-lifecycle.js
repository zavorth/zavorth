export function ensureMainWindow(window, { isReady, createWindow, focusWindow, focusExisting = true }) {
    if (!window || window.isDestroyed()) {
        // a closed electron window stays truthy, so replace it before invoking native methods.
        if (isReady) {
            createWindow();
        }
        return;
    }
    if (focusExisting) {
        focusWindow(window);
    }
}
