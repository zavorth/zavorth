import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactElement, ReactNode } from 'react';

import { clearResolvedTokenColors } from '../tokens/resolve';
import { applyThemeSkin, documentThemeTarget } from './apply';
import { isDefaultSkin, resolveThemePalette, resolveThemeSkin, THEME_SKINS } from './registry';
import {
  persistMode,
  persistPalette,
  persistSkinId,
  readStoredMode,
  readStoredSkinId,
  readSystemMode,
  ZAVORTH_THEME_MODE_KEY,
  ZAVORTH_THEME_SKIN_KEY,
} from './storage';
import { DEFAULT_SKIN_ID, type ResolvedThemeMode, type ThemeMode, type ThemeSkin } from './types';

/**
 * The theme, owned by the design system.
 *
 * The host decides nothing here: the provider reads the operator's choice,
 * follows the operating system when they have made none, and paints. Every
 * surface reads the same context, so a theme change reaches all of them at
 * once — including the ones built tomorrow, which have nothing to wire.
 */

/** What is on screen right now. */
export interface ThemePaintState {
  /** The mode the operator picked. */
  readonly mode: ThemeMode;
  /** The mode on screen, after `system` was resolved. */
  readonly resolvedMode: ResolvedThemeMode;
  /** The skin on screen. */
  readonly skin: ThemeSkin;
  /** Whether the skin on screen is only a preview. */
  readonly isPreviewing: boolean;
}

/** Everything a surface needs to show and change the theme. */
export interface ThemeContextValue extends ThemePaintState {
  /** Every skin the host offers. */
  readonly skins: readonly ThemeSkin[];
  /**
   * The skin the operator chose.
   *
   * It stays the chosen one while another skin is being previewed: a preview
   * is a look, not a decision, and a surface that shows the selection has to
   * show the decision.
   */
  readonly committedSkin: ThemeSkin;
  /** Changes the mode. The skin is untouched. */
  readonly setMode: (mode: ThemeMode) => void;
  /** Changes the skin. The mode is untouched. */
  readonly setSkin: (skinId: string) => void;
  /** Paints a skin without committing to it. */
  readonly previewSkin: (skinId: string) => void;
  /** Goes back to the committed skin. */
  readonly clearPreview: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Resolves the mode the operator picked into the mode on screen. */
export function resolveThemeMode(mode: ThemeMode, systemMode: ResolvedThemeMode): ResolvedThemeMode {
  return mode === 'system' ? systemMode : mode;
}

/**
 * Keeps the first-frame cache in step with the committed skin.
 *
 * The cache exists so a window that opens before the bundle loads still
 * paints the palette the operator chose. Both modes are written, because the
 * window that opens next may follow the operating system into the other one.
 *
 * A preview never reaches the cache: a window closed while the operator was
 * looking at a palette must not open on that palette.
 */
function cacheCommittedSkin(skin: ThemeSkin): void {
  if (isDefaultSkin(skin)) return;

  persistPalette('light', resolveThemePalette(skin, 'light'));
  persistPalette('dark', resolveThemePalette(skin, 'dark'));
}

/**
 * Paints the stored theme before React mounts.
 *
 * The module runs as soon as it is imported, which is before the first
 * frame. Painting here means the window opens on the operator's theme rather
 * than on the default one for a frame.
 */
function paintStoredTheme(): void {
  const target = documentThemeTarget();
  if (target === null) return;

  const mode = resolveThemeMode(readStoredMode(), readSystemMode());
  const skin = resolveThemeSkin(readStoredSkinId());
  applyThemeSkin(skin, mode, target);
  cacheCommittedSkin(skin);
}

paintStoredTheme();

export interface ThemeProviderProps {
  readonly children: ReactNode;
  /**
   * Called after every paint.
   *
   * A host that has to tell something outside the page about the theme — the
   * native window chrome, for instance — hooks in here instead of watching
   * the document for changes.
   */
  readonly onThemeChange?: ((state: ThemePaintState) => void) | undefined;
}

/**
 * Publishes the theme to the tree.
 *
 * The provider is controlled by the operator: it owns the preference, it
 * persists it, and it follows the operating system while the preference says
 * `system`.
 */
export function ThemeProvider({ children, onThemeChange }: ThemeProviderProps): ReactElement {
  const [mode, setModeState] = useState<ThemeMode>(() => readStoredMode());
  const [skinId, setSkinIdState] = useState<string>(() => readStoredSkinId() ?? DEFAULT_SKIN_ID);
  const [systemMode, setSystemMode] = useState<ResolvedThemeMode>(() => readSystemMode());
  const [previewSkinId, setPreviewSkinId] = useState<string | null>(null);

  const resolvedMode = resolveThemeMode(mode, systemMode);
  const paintedSkinId = previewSkinId ?? skinId;
  const paintedSkin = resolveThemeSkin(paintedSkinId);
  const committedSkin = resolveThemeSkin(skinId);

  /* Follow the operating system while the preference says `system`. */
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }

    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (): void => setSystemMode(query.matches ? 'dark' : 'light');
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  /*
   * Every desktop window is another renderer on the same origin, so a switch
   * made in one window only repaints that window. The `storage` event fires
   * in the others, which is exactly the set that needs to catch up.
   */
  useEffect(() => {
    const onStorage = (event: StorageEvent): void => {
      if (event.key !== null && event.key !== ZAVORTH_THEME_MODE_KEY && event.key !== ZAVORTH_THEME_SKIN_KEY) {
        return;
      }

      setModeState(readStoredMode());
      setSkinIdState(readStoredSkinId() ?? DEFAULT_SKIN_ID);
      setPreviewSkinId(null);
    };

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /* Paint. */
  useEffect(() => {
    const target = documentThemeTarget();
    if (target === null) return;

    applyThemeSkin(paintedSkin, resolvedMode, target);
    clearResolvedTokenColors();

    onThemeChange?.({
      mode,
      resolvedMode,
      skin: paintedSkin,
      isPreviewing: previewSkinId !== null,
    });
  }, [mode, resolvedMode, paintedSkin, previewSkinId, onThemeChange]);

  const setMode = useCallback((next: ThemeMode): void => {
    setModeState(next);
    setPreviewSkinId(null);
    persistMode(next);
  }, []);

  const setSkin = useCallback((nextSkinId: string): void => {
    setSkinIdState(nextSkinId);
    setPreviewSkinId(null);
    persistSkinId(nextSkinId);
    cacheCommittedSkin(resolveThemeSkin(nextSkinId));
  }, []);

  const previewSkin = useCallback((nextSkinId: string): void => {
    setPreviewSkinId(nextSkinId);
  }, []);

  const clearPreview = useCallback((): void => {
    setPreviewSkinId(null);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      resolvedMode,
      skin: paintedSkin,
      isPreviewing: previewSkinId !== null,
      skins: THEME_SKINS,
      committedSkin,
      setMode,
      setSkin,
      previewSkin,
      clearPreview,
    }),
    [mode, resolvedMode, paintedSkin, previewSkinId, committedSkin, setMode, setSkin, previewSkin, clearPreview],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Reads the theme of the nearest provider.
 *
 * Throws when there is no provider, because a surface that silently renders
 * the default theme outside a provider is a bug that only shows up in one
 * host.
 */
export function useTheme(): ThemeContextValue {
  const theme = useContext(ThemeContext);
  if (!theme) {
    throw new Error('useTheme must be called inside a <ThemeProvider>');
  }
  return theme;
}
