/**
 * Quick Entry — the global-hotkey mini composer.
 *
 * A small frameless always-on-top window that a global shortcut summons from
 * anywhere so the user can fire a prompt at Hermes without raising the whole
 * app. The window carries NO gateway connection of its own: it forwards the
 * text to the primary renderer, which sends it through the SAME prompt-submit
 * path the normal composer uses (see app/contrib/hooks/use-quick-entry-bridge).
 *
 * Everything Electron-free lives here so the parts that actually break a user —
 * accelerator validation, "disabled means never register", and surfacing a
 * shortcut another app already owns — are unit-testable without booting
 * Electron. main.ts owns the BrowserWindow, the file I/O, and the real
 * `globalShortcut`.
 */
declare const DEFAULT_QUICK_ENTRY_SHORTCUT = "CommandOrControl+Shift+Space";
declare const QUICK_ENTRY_WINDOW_WIDTH = 640;
declare const QUICK_ENTRY_WINDOW_HEIGHT = 168;
declare const QUICK_ENTRY_TOP_FRACTION = 0.22;
/** Why a shortcut string was rejected. The renderer maps these to copy. */
export type QuickEntryShortcutError = 'empty' | 'invalid-key' | 'invalid-modifier' | 'no-key' | 'no-modifier' | 'reserved';
export type QuickEntryShortcutParse = {
    ok: false;
    reason: QuickEntryShortcutError;
} | {
    accelerator: string;
    ok: true;
};
/**
 * Validate + normalize a user-typed accelerator.
 *
 * Rules beyond Electron's own grammar, both deliberate:
 * - At least one modifier. A bare global key steals that key from EVERY app.
 * - `Escape` can't be the key: inside the window Escape means "hide", so
 *   binding it globally would make the shortcut un-toggleable.
 */
export declare function parseQuickEntryShortcut(raw: unknown): QuickEntryShortcutParse;
/** The persisted shape of `quick-entry.json` (main-process owned). */
export interface QuickEntrySettings {
    enabled: boolean;
    shortcut: string;
}
/**
 * Raw persisted JSON → usable settings. A malformed/absent file, or a shortcut
 * that no longer validates (hand-edited, or from a future build), falls back to
 * the default shortcut rather than leaving the feature un-summonable.
 */
export declare function sanitizeQuickEntrySettings(raw: unknown): QuickEntrySettings;
/** The slice of Electron's `globalShortcut` we use (injected for testing). */
export interface GlobalShortcutLike {
    isRegistered(accelerator: string): boolean;
    register(accelerator: string, callback: () => void): boolean;
    unregister(accelerator: string): void;
}
/**
 * What Settings shows. `registered` is the ground truth (we asked the OS);
 * `error` distinguishes "you turned it off" from "another app owns that chord",
 * which is the failure this feature must never swallow.
 */
export interface QuickEntryRegistration {
    error: null | QuickEntryRegistrationError;
    registered: boolean;
    shortcut: string;
}
export type QuickEntryRegistrationError = 'invalid' | 'taken';
export interface QuickEntryShortcutController {
    /** Registration state as of the last apply. */
    current(): QuickEntryRegistration;
    /** Release the shortcut (quit / feature off). Idempotent. */
    dispose(): void;
    /** Re-register to match `settings`. Returns the resulting state. */
    apply(settings: QuickEntrySettings): QuickEntryRegistration;
}
/**
 * Owns the one live global accelerator. Single resolver so every caller — boot,
 * the settings write, quit — gets the same answer and we can never leak two
 * registrations for one feature.
 *
 * Disabled settings never touch `register()` at all: a user who turned Quick
 * Entry off must not have their chord silently held hostage.
 */
export declare function createQuickEntryShortcut(globalShortcut: GlobalShortcutLike, onTrigger: () => void): QuickEntryShortcutController;
/**
 * Where the quick window opens on a given display work area. Centered
 * horizontally, a fraction down from the top, and clamped so it stays fully
 * inside the work area on small/odd displays.
 */
export declare function quickEntryWindowBounds(workArea?: {
    height: number;
    width: number;
    x: number;
    y: number;
}): {
    height: number;
    width: number;
    x: number;
    y: number;
};
export { DEFAULT_QUICK_ENTRY_SHORTCUT, QUICK_ENTRY_TOP_FRACTION, QUICK_ENTRY_WINDOW_HEIGHT, QUICK_ENTRY_WINDOW_WIDTH };
