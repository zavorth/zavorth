/**
 * HUD snap-to-pointer — global OS shortcut while the HUD is open.
 *
 * Tap ⌘⇧G (CommandOrControl+Shift+G) from any app to park the HUD bar under
 * the cursor. Main owns registration — same authority split as Quick Entry.
 * Electron's globalShortcut is press-only (no keyup), so this is tap-to-snap,
 * not hold-to-follow.
 */
export const DEFAULT_HUD_SNAP_SHORTCUT = 'CommandOrControl+Shift+G';
export function createHudSnapShortcut(globalShortcut, onSnap) {
    let active = null;
    const release = () => {
        if (active) {
            try {
                globalShortcut.unregister(active);
            }
            catch {
                // Best effort — a dead accelerator must not block re-register.
            }
            active = null;
        }
    };
    return {
        register() {
            release();
            const accelerator = DEFAULT_HUD_SNAP_SHORTCUT;
            let ok = false;
            try {
                ok = globalShortcut.isRegistered(accelerator) ? false : globalShortcut.register(accelerator, onSnap);
            }
            catch {
                ok = false;
            }
            active = ok ? accelerator : null;
            return ok;
        },
        dispose() {
            release();
        }
    };
}
