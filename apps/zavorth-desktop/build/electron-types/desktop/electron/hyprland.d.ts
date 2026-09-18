import type { EnumeratedWindow } from './window-below';
/**
 * Path to the running instance's command socket, or null when Hyprland is not
 * the compositor.
 *
 * The instance signature is what makes this per-instance — two Hyprlands on one
 * machine have two sockets. The `/run/user/<uid>` fallback mirrors Hyprland's
 * own client code for sessions that don't export `XDG_RUNTIME_DIR`.
 */
export declare function hyprlandSocketPath(env: NodeJS.ProcessEnv, uid: number): null | string;
/**
 * `j/clients` payload → the windows that could be underneath us, most recently
 * used first.
 *
 * Three corrections turn Hyprland's answer into the one `pickWindowBelow`
 * wants:
 *
 *   - Order. The list arrives in the compositor's internal order, not z-order.
 *     `focusHistoryID` is 0 for the focused window, 1 for the one before it, and
 *     so on, which is the ordering the caller actually means by "underneath":
 *     the app the user was last working in.
 *   - Ourselves. Dropped, and this is load-bearing rather than tidiness. On X11
 *     the list is true stacking order, so walking past our own window and
 *     taking the next one is what "below" means. Focus history is not stacking
 *     order: the HUD floats always-on-top while the user works in the app
 *     beneath it, so the app we want to report is the focused one and WE are
 *     further down the list. Slicing after ourselves would skip straight past
 *     the answer and name something the user last touched ten minutes ago.
 *     Leaving ourselves out puts `pickWindowBelow` on its overlap-only path,
 *     which reads a focus-ordered list correctly.
 *   - Workspace. `clients` spans every workspace, and windows on a workspace
 *     you cannot see occupy the same coordinates as the ones you can. Left in,
 *     they win the overlap test against our bounds and the tool confidently
 *     reports a window on another desktop. Our own window pins which workspace
 *     is the visible one — the one use we have for it before dropping it; if we
 *     can't find ourselves we keep everything, which is no worse than the X11
 *     path.
 */
export declare function parseHyprlandClients(payload: string, selfPid: number): EnumeratedWindow[];
/** One request on the command socket, always closed, never left hanging. */
export declare function hyprlandRequest(socketPath: string, command: string): Promise<null | string>;
/**
 * Every window Hyprland can see, front-to-back, or null when this isn't a
 * Hyprland session or the compositor didn't answer — which is the caller's cue
 * to fall back to the X11 enumerator.
 */
export declare function readHyprlandWindows(selfPid: number, env?: NodeJS.ProcessEnv, uid?: number): Promise<EnumeratedWindow[] | null>;
