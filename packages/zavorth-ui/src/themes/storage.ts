import { DEFAULT_SKIN_ID, type ResolvedThemeMode, type ThemeMode } from './types';

/**
 * Where the theme lives between sessions.
 *
 * Appearance is a renderer concern — it decides what the window paints — so
 * it lives beside the renderer that paints it, not in the runtime. Every
 * desktop window is another renderer on the same origin, which is why the
 * choice is also read back through the `storage` event.
 */

/** The mode the operator picked. */
export const ZAVORTH_THEME_MODE_KEY = 'zavorth.theme.mode';

/** The skin the operator picked. */
export const ZAVORTH_THEME_SKIN_KEY = 'zavorth.theme.skin';

/** The painted palette, one per mode, so the first frame can be right. */
export const ZAVORTH_THEME_PALETTE_KEY = 'zavorth.theme.palette';

/** The storage key that holds the palette of one mode. */
export function paletteStorageKey(mode: ResolvedThemeMode): string {
  return `${ZAVORTH_THEME_PALETTE_KEY}.${mode}`;
}

/** Reads the mode the operator picked. `system` when nothing was chosen. */
export function readStoredMode(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(ZAVORTH_THEME_MODE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
  } catch {
    // A restricted storage context still gets a working theme.
  }
  return 'system';
}

/** Reads the skin the operator picked. `null` when nothing was chosen. */
export function readStoredSkinId(): string | null {
  try {
    return window.localStorage.getItem(ZAVORTH_THEME_SKIN_KEY);
  } catch {
    return null;
  }
}

/** Remembers the mode the operator picked. */
export function persistMode(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(ZAVORTH_THEME_MODE_KEY, mode);
  } catch {
    // The choice still applies to this session even when it cannot be stored.
  }
}

/** Remembers the skin the operator picked. */
export function persistSkinId(skinId: string): void {
  try {
    window.localStorage.setItem(ZAVORTH_THEME_SKIN_KEY, skinId);
  } catch {
    // The choice still applies to this session even when it cannot be stored.
  }
}

/**
 * Remembers the painted palette.
 *
 * The first frame of a new window happens before the bundle has loaded, so
 * the palette is kept where an inline script can reach it. Without it, a
 * window would open on the default palette and then jump to the chosen one —
 * a flash of the wrong product.
 *
 * Each mode keeps its own copy: the operating system can flip between the
 * moment the palette was painted and the moment the window opens, and the
 * first frame has to answer for the mode it is actually in.
 */
export function persistPalette(mode: ResolvedThemeMode, palette: Readonly<Record<string, string>>): void {
  try {
    window.localStorage.setItem(paletteStorageKey(mode), JSON.stringify(palette));
  } catch {
    // The palette is an optimisation for the first frame, not a requirement.
  }
}

/**
 * The inline script that paints the first frame.
 *
 * It runs before the bundle loads and does three things: it resolves the
 * mode, it names the skin, and it writes the palette the operator last saw.
 * It has to be small and dependency-free — it is the only code that runs
 * before the product exists.
 *
 * The default skin is skipped on purpose: its palette is the stylesheet's
 * own, so a cached copy of it would only ever be a stale copy of something
 * the stylesheet already knows better.
 */
export const ZAVORTH_THEME_BOOT_SCRIPT = `(function () {
  try {
    var mode = localStorage.getItem('${ZAVORTH_THEME_MODE_KEY}');
    var dark = mode === 'dark' || (mode !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var root = document.documentElement;
    var resolved = dark ? 'dark' : 'light';
    root.setAttribute('data-zv-mode', resolved);
    var skin = localStorage.getItem('${ZAVORTH_THEME_SKIN_KEY}');
    if (skin) {
      root.setAttribute('data-zv-skin', skin);
      if (skin !== '${DEFAULT_SKIN_ID}') {
        var palette = localStorage.getItem('${ZAVORTH_THEME_PALETTE_KEY}.' + resolved);
        if (palette) {
          var values = JSON.parse(palette);
          for (var key in values) {
            if (Object.prototype.hasOwnProperty.call(values, key)) {
              root.style.setProperty('--zv-skin-' + key, values[key]);
            }
          }
        }
      }
    }
  } catch (error) {
    // Storage or JSON unavailable: the stylesheet's own palette stays.
  }
})();`;

/** Reads the operating system's brightness. */
export function readSystemMode(): ResolvedThemeMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
