declare const SESSION_WINDOW_MIN_WIDTH = 420;
declare const SESSION_WINDOW_MIN_HEIGHT = 620;
declare function chatWindowWebPreferences(preloadPath: string): {
    preload: string;
    contextIsolation: boolean;
    webviewTag: boolean;
    sandbox: boolean;
    nodeIntegration: boolean;
    devTools: boolean;
    autoplayPolicy: "no-user-gesture-required";
    focusOnNavigation: boolean;
};
declare function buildSessionWindowUrl(sessionId: string, { devServer, profile, rendererIndexPath, watch }?: any): string;
declare function buildInstanceWindowUrl({ devServer, rendererIndexPath }?: any): string;
declare function instanceWindowBounds(base: {
    x: number;
    y: number;
    width: number;
    height: number;
} | null, fallback: any): any;
declare function createSessionWindowRegistry(): {
    openOrFocus: (sessionId: any, factory: any) => any;
    get: (key: any) => any;
    has: (key: any) => boolean;
    readonly size: number;
};
export { buildInstanceWindowUrl, buildSessionWindowUrl, chatWindowWebPreferences, createSessionWindowRegistry, instanceWindowBounds, SESSION_WINDOW_MIN_HEIGHT, SESSION_WINDOW_MIN_WIDTH };
