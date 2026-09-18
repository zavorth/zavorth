/**
 * HUD windowing profile — one object for every operation that used to
 * special-case OS / Ozone / compositor.
 *
 * The Ozone backend (not the login session) is the normalizer: Electron 20+
 * prefers a native Wayland surface on a Wayland session, so `setBounds`
 * position is a no-op there and ignore-mouse restore works. X11 is the
 * inverse. macOS and Windows keep the click-through + renderer-drag design.
 *
 * Capabilities are derived once. Callers ask the profile, they do not
 * re-derive "linux && click-through".
 */
export type HudOzoneBackend = 'wayland' | 'x11';
export type HudWindowingBackend = 'cocoa' | 'win32' | HudOzoneBackend;
export type HudInput = 'click-through' | 'solid';
export type HudMove = 'native-drag' | 'renderer';
export interface HudWindowing {
    backend: HudWindowingBackend;
    /** Whether the window may ignore the mouse (restore is known to work). */
    ignoreMouse: boolean;
    input: HudInput;
    move: HudMove;
    /** Client can set global x/y. Native Wayland cannot. */
    clientPlacement: boolean;
    /** Immediate Ctrl+primary-button grab (X11 renderer drag). */
    controlDrag: boolean;
    /** Temporary all-workspaces during a renderer grab (X11/KWin). */
    workspaceTransfer: boolean;
    /** Main must poll the cursor; `{ forward: true }` is unavailable. */
    cursorFeed: boolean;
}
/** Slice the renderer is allowed to see. */
export interface HudWindowingView {
    clientPlacement: boolean;
    controlDrag: boolean;
    nativeDrag: boolean;
    /** The OS window cannot punch click-through holes (Linux X11). */
    solid: boolean;
    workspaceTransfer: boolean;
}
/**
 * The Ozone platform Electron will actually use on Linux.
 *
 * Unset / `auto` follows the session. An explicit `--ozone-platform=x11`
 * (or `desktop.ozone_platform_hint: x11`) is the COSMIC always-on-top escape
 * hatch and lands on the solid / renderer-drag path.
 */
export declare function linuxOzoneBackend(env: NodeJS.ProcessEnv, argv: readonly string[]): HudOzoneBackend;
export declare function resolveHudWindowing(platform: string, env: NodeJS.ProcessEnv, argv: readonly string[]): HudWindowing;
export declare function hudWindowingView(windowing: HudWindowing): HudWindowingView;
