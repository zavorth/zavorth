import { DEFAULT_THEME_SKIN } from './default';
import { deriveThemePalette, synthesizeLightSeed } from './derive';
import { THEME_SKIN_DEFINITIONS } from './skins';
import { DEFAULT_SKIN_ID, type ResolvedThemeMode, type ThemePalette, type ThemeSkin } from './types';

/**
 * The skin registry.
 *
 * Every host reads the same list, so a theme added here shows up in every
 * picker on every surface without a single surface being wired. That is the
 * whole point of the registry living in the design system rather than in an
 * application.
 */

/** Every skin, with both modes materialised. */
export const THEME_SKINS: readonly ThemeSkin[] = [
  DEFAULT_THEME_SKIN,
  ...THEME_SKIN_DEFINITIONS,
].map((definition) => ({
  id: definition.id,
  labelKey: definition.labelKey,
  descriptionKey: definition.descriptionKey,
  light: definition.light ?? synthesizeLightSeed(definition.dark),
  dark: definition.dark,
}));

/** Looks a skin up by id. */
export const THEME_SKINS_BY_ID: Readonly<Record<string, ThemeSkin>> = Object.fromEntries(
  THEME_SKINS.map((skin) => [skin.id, skin]),
);

/**
 * The skin used when nothing is chosen or the chosen skin is unknown.
 *
 * A stored skin that no longer exists falls back to the default rather than
 * painting a palette nothing resolves.
 */
export function resolveThemeSkin(id: string | null | undefined): ThemeSkin {
  if (id === null || id === undefined) {
    return THEME_SKINS_BY_ID[DEFAULT_SKIN_ID] as ThemeSkin;
  }

  return THEME_SKINS_BY_ID[id] ?? (THEME_SKINS_BY_ID[DEFAULT_SKIN_ID] as ThemeSkin);
}

/**
 * The palette a skin paints in one mode.
 *
 * The default skin is the stylesheet's own palette, so it is read from the
 * document rather than re-derived: re-deriving it would paint a slightly
 * different Zavorth than the one the token files declare.
 */
export function resolveThemePalette(skin: ThemeSkin, mode: ResolvedThemeMode): ThemePalette {
  return deriveThemePalette(mode === 'dark' ? skin.dark : skin.light, mode);
}

/** Whether the skin is the one the token stylesheet declares itself. */
export function isDefaultSkin(skin: ThemeSkin): boolean {
  return skin.id === DEFAULT_SKIN_ID;
}
