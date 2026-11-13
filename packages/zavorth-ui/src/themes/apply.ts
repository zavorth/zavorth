import { isDefaultSkin, resolveThemePalette } from './registry';
import {
  THEME_PALETTE_ROLES,
  ZAVORTH_MODE_ATTRIBUTE,
  ZAVORTH_SKIN_ATTRIBUTE,
  type ResolvedThemeMode,
  type ThemeSkin,
} from './types';

/**
 * Puts a theme on the document.
 *
 * The whole system is one attribute and a set of custom properties. A skin
 * fills the skin tier; the alias tier names the roles; every surface reads
 * the alias tier. Nothing else has to know a theme exists, which is why a
 * surface built tomorrow is themed by construction.
 */

/** The part of the document root the applier touches. */
export interface ThemeTarget {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  readonly style: {
    setProperty(name: string, value: string): void;
    removeProperty(name: string): void;
  };
}

/** The document root, when there is one. */
export function documentThemeTarget(): ThemeTarget | null {
  if (typeof document === 'undefined') return null;
  return document.documentElement;
}

/**
 * Removes every skin override.
 *
 * The default palette lives in the stylesheet, so the way back to it is to
 * stop overriding it — not to write the same values back.
 */
export function clearThemeSkin(target: ThemeTarget): void {
  for (const role of THEME_PALETTE_ROLES) {
    target.style.removeProperty(`--zv-skin-${role}`);
  }
}

/**
 * Applies a skin in one mode.
 *
 * The mode is written as an attribute rather than resolved in CSS: a skin
 * that paints a bright surface in "dark" mode has to be able to say so, and
 * an attribute is the only way for the stylesheet to know which palette is
 * on screen.
 */
export function applyThemeSkin(
  skin: ThemeSkin,
  mode: ResolvedThemeMode,
  target: ThemeTarget,
): void {
  target.setAttribute(ZAVORTH_MODE_ATTRIBUTE, mode);
  target.setAttribute(ZAVORTH_SKIN_ATTRIBUTE, skin.id);

  if (isDefaultSkin(skin)) {
    clearThemeSkin(target);
    return;
  }

  const palette = resolveThemePalette(skin, mode);
  for (const role of THEME_PALETTE_ROLES) {
    target.style.setProperty(`--zv-skin-${role}`, palette[role]);
  }
}
