type MainWindowLike = {
    isDestroyed: () => boolean;
};
type EnsureMainWindowOptions<T extends MainWindowLike> = {
    isReady: boolean;
    createWindow: () => unknown;
    focusWindow: (window: T) => unknown;
    focusExisting?: boolean;
};
export declare function ensureMainWindow<T extends MainWindowLike>(window: T | null | undefined, { isReady, createWindow, focusWindow, focusExisting }: EnsureMainWindowOptions<T>): void;
export {};
