/**
 * Hyprland (Omarchy, etc.) tiles a new Electron toplevel by default.
 * `alwaysOnTop` is compositor-owned on native Wayland, and `xdg_toplevel.move`
 * — the native HUD drag path — is ignored on a tiled window. The bar then
 * sits in the layout instead of over the user's work, which is the whole HUD.
 *
 * We already speak Hyprland's command socket for `read_window_below`. After
 * the HUD maps, ask that same socket to float and pin this title. Pin is the
 * always-on-top analogue (all workspaces, above tiled clients).
 *
 * Hyprland 0.55+ on a Lua config evaluates `dispatch` as Lua, so the classic
 * `setfloating` / `pin` strings fail there and the `hl.dsp.*` forms fail on a
 * hyprlang session. Which grammar a session speaks is only discoverable by
 * trying; we probe once and cache it.
 */
export type HyprlandDispatchReply = 'ok' | 'wrong-syntax' | 'failed';
export type HudHyprlandClient = {
    address: string;
    floating: boolean;
    pinned: boolean;
};
export type HyprlandRequestFn = (socketPath: string, command: string) => Promise<null | string>;
export declare function resetHyprlandDispatchSyntax(): void;
/**
 * Hyprland's textual reply to a `dispatch`. "ok" applied. A Lua parse error or
 * "Invalid dispatcher" means we used the other grammar. Anything else is the
 * right grammar aimed at a missing window — retry the lookup, not the syntax.
 *
 * Reply strings are what Hyprland 0.54 (hyprlang) and 0.56 (Lua config) actually
 * write; they are the probe, not a guess.
 */
export declare function classifyHyprlandDispatchReply(reply: string): HyprlandDispatchReply;
/** First mapped client whose title is exactly the HUD's. */
export declare function parseHudHyprlandClient(payload: string, title: string): HudHyprlandClient | null;
export declare function hudOverlayCommands(address: string, action: 'float' | 'pin'): {
    legacy: string;
    lua: string;
};
/**
 * Float and pin the HUD on Hyprland. No-op on every other compositor.
 * Fire-and-forget from the HUD reveal path; retries because `j/clients` can
 * lag the first frame.
 */
export declare function promoteHudOnHyprland(options: {
    title: string;
    attempts?: number;
    delayMs?: number;
    env?: NodeJS.ProcessEnv;
    request?: HyprlandRequestFn;
    sleep?: (ms: number) => Promise<void>;
    uid?: number;
}): Promise<boolean>;
