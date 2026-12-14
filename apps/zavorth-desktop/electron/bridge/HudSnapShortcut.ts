/**
 * HUD snap-to-pointer — global OS shortcut while a HUD surface is open
 * (Hermes pattern).
 *
 * Tap Ctrl+Shift+G from any app to park the HUD bar under the cursor.
 * Main owns registration — same authority split as Quick Entry.
 * Electron's globalShortcut is press-only (no keyup), so this is
 * tap-to-snap, not hold-to-follow.
 */

export const DEFAULT_HUD_SNAP_SHORTCUT = 'CommandOrControl+Shift+G';

/** Structural minimum of Electron's globalShortcut module. */
export interface GlobalShortcutLike {
  register(accelerator: string, callback: () => void): boolean;
  unregister(accelerator: string): void;
  isRegistered(accelerator: string): boolean;
}

export interface HudSnapShortcutController {
  /** Register the global chord. Returns false when another app owns it. */
  register: () => boolean;
  /** Release the chord (HUD closed / quit). Idempotent. */
  dispose: () => void;
}

export function createHudSnapShortcut(
  globalShortcut: GlobalShortcutLike,
  onSnap: () => void,
): HudSnapShortcutController {
  let active: string | null = null;

  const release = (): void => {
    if (!active) {
      return;
    }

    try {
      globalShortcut.unregister(active);
    } catch {
      // Best effort — a dead accelerator must not block re-register.
    }

    active = null;
  };

  return {
    register(): boolean {
      release();

      const accelerator = DEFAULT_HUD_SNAP_SHORTCUT;
      let ok = false;

      try {
        ok = globalShortcut.isRegistered(accelerator) ? false : globalShortcut.register(accelerator, onSnap);
      } catch {
        ok = false;
      }

      active = ok ? accelerator : null;
      return ok;
    },
    dispose(): void {
      release();
    },
  };
}
