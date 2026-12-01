import type { ThemeSkinDefinition } from './types';

/**
 * The design system's own skin.
 *
 * Shipped default palette: clean, deep obsidian dark with crisp contrast,
 * and bright, neutral light. Directly aligns with Claude Desktop / Raycast / Hermes.
 */
export const DEFAULT_THEME_SKIN: ThemeSkinDefinition = {
  id: 'zavorth',
  labelKey: 'theme.skin.zavorth',
  descriptionKey: 'theme.skin.zavorth.description',
  light: {
    canvas: '#ffffff',
    foreground: '#18181b',
    raised: '#f4f4f5',
    sunken: '#fafafa',
    overlay: '#ffffff',
    mutedForeground: '#71717a',
    accent: '#2563eb',
    stroke: '#2563eb',
    wash: '#eff6ff',
    border: '#e4e4e7',
    danger: '#dc2626',
  },
  dark: {
    canvas: '#141416',
    foreground: '#f4f4f5',
    raised: '#1c1c1f',
    sunken: '#0f0f11',
    overlay: '#1c1c1f',
    mutedForeground: '#8b8b94',
    accent: '#3b82f6',
    stroke: '#3b82f6',
    wash: '#172554',
    border: '#27272a',
    danger: '#ef4444',
  },
};
