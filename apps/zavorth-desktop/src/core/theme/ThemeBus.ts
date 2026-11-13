import { atom, computed } from 'nanostores';
import { ZAVORTH_THEME_ATTRIBUTE } from '@zavorth/ui';

/**
 * The desktop's theme.
 *
 * The operator's choice wins; the operating system decides when they have
 * made none. The choice is a renderer concern — it decides what the window
 * paints — so it lives beside the renderer that paints it, not in the
 * runtime.
 *
 * The attribute is applied to the document root, and the design system
 * resolves every token from it. Changing it repaints the whole surface with
 * no reload and no second code path.
 */

/** What the operator chose. */
export type ThemePreference = 'light' | 'dark' | 'system';

/** The theme that is actually on screen. */
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'zavorth.theme';

function readStoredPreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
  } catch {
    // Storage may be unavailable; the system theme is a safe floor.
  }
  return 'system';
}

function readSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** What the operator chose. */
export const themePreferenceStore = atom<ThemePreference>(readStoredPreference());

/** The theme the operating system is asking for. */
const systemThemeStore = atom<ResolvedTheme>(readSystemTheme());

/** The theme that is on screen right now. */
export const resolvedThemeStore = computed(
  [themePreferenceStore, systemThemeStore],
  (preference, system): ResolvedTheme => (preference === 'system' ? system : preference),
);

/** Paints the resolved theme onto the document root. */
function applyTheme(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute(ZAVORTH_THEME_ATTRIBUTE, resolvedThemeStore.get());
}

/**
 * Changes the theme and remembers the choice.
 *
 * @param preference - The theme to use, or `system` to follow the operating
 * system again.
 */
export function setThemePreference(preference: ThemePreference): void {
  themePreferenceStore.set(preference);

  try {
    window.localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // The choice still applies to this session even when it cannot be stored.
  }

  applyTheme();
}

/**
 * Applies the theme and keeps it in step with the operating system.
 *
 * @returns The disposer that stops following the system.
 */
export function initializeTheme(): () => void {
  applyTheme();

  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }

  const query = window.matchMedia('(prefers-color-scheme: dark)');
  const onSystemChange = (): void => {
    systemThemeStore.set(query.matches ? 'dark' : 'light');
    applyTheme();
  };

  query.addEventListener('change', onSystemChange);
  return () => query.removeEventListener('change', onSystemChange);
}
