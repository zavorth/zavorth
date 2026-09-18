/**
 * HUD overlay adapters.
 *
 * Electron `alwaysOnTop` is the generic ask. Some compositors ignore it
 * (Hyprland tiles the toplevel; COSMIC drops z-order). Each adapter speaks
 * that compositor's dialect; `promoteHudOverlay` is the one call site.
 */
export interface HudElectronOverlayWindow {
    setAlwaysOnTop(flag: boolean, level?: string): void;
    setVisibleOnAllWorkspaces?(visible: boolean, options?: {
        skipTransformProcessType?: boolean;
        visibleOnFullScreen?: boolean;
    }): void;
}
/** Chrome Electron itself can honour. Compositor IPC is `promoteHudOverlay`. */
export declare function applyHudElectronOverlay(win: HudElectronOverlayWindow, platform: string): void;
/**
 * Ask the running compositor to treat the HUD as an overlay. Hyprland is the
 * first adapter (float + pin). Sway/niri hang off this same function later.
 * Returns true when an adapter applied; false is "nothing to do / not that WM".
 */
export declare function promoteHudOverlay(options: {
    title: string;
}): Promise<boolean>;
