import type { ThemeSkinDefinition } from './types';

/**
 * The design system's own skin.
 *
 * This is the palette the product shipped with: cool, bluish neutrals and an
 * indigo brand. It is also the one skin the token stylesheet declares
 * directly, which is why applying it means removing any override rather than
 * writing one — the stylesheet is already the right answer, and deriving it
 * again would paint a slightly different product.
 *
 * The seeds below are the stylesheet's own colours. They exist so that the
 * skin can be listed, previewed and compared like any other.
 */
export const DEFAULT_THEME_SKIN: ThemeSkinDefinition = {
  id: 'zavorth',
  labelKey: 'theme.skin.zavorth',
  descriptionKey: 'theme.skin.zavorth.description',
  light: {
    canvas: '#f7f9fc',
    foreground: '#272d3a',
    raised: '#ffffff',
    sunken: '#eff2f7',
    overlay: '#ffffff',
    mutedForeground: '#687185',
    accent: '#435dc7',
    stroke: '#435dc7',
    wash: '#e5ebfd',
    border: '#535c6d',
    danger: '#b03a3a',
  },
  dark: {
    canvas: '#1c212c',
    foreground: '#eff2f7',
    raised: '#272d3a',
    sunken: '#0a0d12',
    overlay: '#313746',
    mutedForeground: '#838da2',
    accent: '#7c96ee',
    stroke: '#7c96ee',
    wash: '#1f2b53',
    border: '#a6aec0',
    danger: '#e47272',
  },
};
