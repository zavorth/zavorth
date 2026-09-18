import { BrowserWindow } from 'electron';
interface WakeIndicatorWindowOptions {
    devServer?: string;
    isMac: boolean;
    loadWindowUrl: (window: BrowserWindow, url: string, label: string) => void;
    log: (message: string) => void;
    preloadPath: string;
    rendererIndex: () => string;
    wireWindow: (window: BrowserWindow) => void;
}
export declare function createWakeIndicatorWindowController({ devServer, isMac, loadWindowUrl, log, preloadPath, rendererIndex, wireWindow }: WakeIndicatorWindowOptions): {
    close: () => void;
    getState: () => "hidden" | "detected" | "capturing";
    reposition: () => void;
    setState: (value: unknown) => void;
};
export {};
