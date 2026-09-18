export declare const BROWSER_WINDOW_WIDTH = 960;
export declare const BROWSER_WINDOW_HEIGHT = 720;
export declare const BROWSER_WINDOW_MIN_WIDTH = 480;
export declare const BROWSER_WINDOW_MIN_HEIGHT = 400;
/**
 * Renderer URL for a popped-out Browser. `tab` is the `$previewTabs` id the
 * window should show — the tab stays in storage so closing the window can
 * dock it again. Absent/blank tab is still a valid Browser window (blank page).
 */
export declare function buildBrowserWindowUrl(tabId: null | string | undefined, { devServer, rendererIndexPath }?: {
    devServer?: null | string;
    rendererIndexPath?: string;
}): string;
