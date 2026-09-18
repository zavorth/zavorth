/**
 * HUD snap-to-pointer — global OS shortcut while the HUD is open.
 *
 * Tap ⌘⇧G (CommandOrControl+Shift+G) from any app to park the HUD bar under
 * the cursor. Main owns registration — same authority split as Quick Entry.
 * Electron's globalShortcut is press-only (no keyup), so this is tap-to-snap,
 * not hold-to-follow.
 */
import type { GlobalShortcutLike } from './quick-entry';
export declare const DEFAULT_HUD_SNAP_SHORTCUT = "CommandOrControl+Shift+G";
export interface HudSnapShortcutController {
    /** Register the global chord. Returns false when another app owns it. */
    register(): boolean;
    /** Release the chord (HUD closed / quit). Idempotent. */
    dispose(): void;
}
export declare function createHudSnapShortcut(globalShortcut: GlobalShortcutLike, onSnap: () => void): HudSnapShortcutController;
