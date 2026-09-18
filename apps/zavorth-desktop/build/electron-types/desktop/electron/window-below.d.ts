export interface EnumeratedWindow {
    app: string;
    bounds: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    id: number;
    pid: number;
    title: string;
}
export interface WindowBelowResult {
    frontmost: {
        app: string;
        title: string;
    } | null;
    note?: string;
    platform: string;
    window: {
        app: string;
        bounds: {
            x: number;
            y: number;
            width: number;
            height: number;
        };
        id: number;
        title: string;
    } | null;
}
export interface WindowBelowUnavailable {
    error: string;
    platform: string;
}
/**
 * Why enumeration just failed, in terms the user can act on.
 *
 * The generic "could not determine the window underneath" this replaces is a
 * dead end on Linux, where the two ways it fails have opposite fixes and
 * neither is guessable: a Wayland session withholds window identity from
 * applications outright, and an X11 session needs `xprop`/`xwininfo` present
 * because that is what the enumerator shells out to.
 *
 * A session with both `WAYLAND_DISPLAY` and `DISPLAY` is Wayland running
 * XWayland, where `xprop` can still answer — so it is treated as X11 and gets
 * the tooling advice rather than being told to change session type.
 *
 * macOS and Windows have no environmental fork like that, so their note is
 * whatever the enumerator actually said. That `detail` is the whole point: a
 * bare "could not enumerate windows on this system" is what a real report came
 * back with (macOS 26, packaged app), and neither the tool result nor the
 * desktop log said whether the module failed to load, the helper failed to
 * spawn, or the OS answered with nothing — three failures with three different
 * fixes, all collapsed into one sentence.
 */
export declare function enumerationFailureNote(platform: string, env: NodeJS.ProcessEnv, detail?: string): string;
/**
 * Pick the window directly underneath ours from a front-to-back window list.
 *
 * Walks past every window owned by our own process (all Hermes windows share
 * the main process pid), then takes the first other-process window whose
 * bounds overlap ours — "underneath" means visually behind, not merely next
 * in z-order on some other display. `frontmost` is the first other-process
 * window regardless of overlap: the app the user was last working in.
 */
export declare function pickWindowBelow(windows: EnumeratedWindow[], selfPid: number, selfBounds: EnumeratedWindow['bounds']): {
    below: EnumeratedWindow | null;
    frontmost: EnumeratedWindow | null;
};
/** Enumeration couldn't run at all, and why. Distinct from an empty list,
 *  which is a real answer meaning "nothing else is on screen". */
export interface EnumerationFailure {
    reason: string;
}
export declare const enumerationFailed: <T>(result: EnumerationFailure | T) => result is EnumerationFailure;
/**
 * Front-to-back window enumeration, or why the platform could not answer.
 *
 * Hyprland first, and only ever on Hyprland — its own IPC sees native Wayland
 * windows, which the X11 enumerator cannot, and it answers null everywhere
 * else so the established path stays the default. Shared by the
 * read_window_below tool and the HUD's game-overlay watch, so the two can
 * never disagree about what the screen looks like.
 */
export declare function enumerateWindowsFrontToBack(selfPid: number, titlesAvailable: boolean): Promise<EnumeratedWindow[] | EnumerationFailure>;
export declare function readWindowBelow(selfPid: number, selfBounds: EnumeratedWindow['bounds'], titlesAvailable: boolean): Promise<WindowBelowResult | WindowBelowUnavailable>;
