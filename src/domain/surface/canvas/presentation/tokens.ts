/**
 * CanvasDesignTokens — native design tokens for the Z-Canvas renderer.
 * Single source of truth for the presentation layer's surfaces, borders,
 * radii and typography, organized in semantic categories.
 *
 * Values are exposed as typed constants and CSS custom properties for
 * host-app theming.
 */

export const CanvasDesignTokens = {
  colors: {
    surface: {
      background: '#191919',
      card: '#202020',
      elevated: '#272727',
    },
    border: {
      subtle: 'rgba(255, 255, 255, 0.06)',
      default: 'rgba(255, 255, 255, 0.12)',
    },
    text: {
      primary: 'rgba(255, 255, 255, 0.92)',
      secondary: 'rgba(255, 255, 255, 0.6)',
      muted: 'rgba(255, 255, 255, 0.4)',
    },
    status: {
      positive: 'rgba(84, 214, 144, 0.85)',
      negative: 'rgba(255, 107, 107, 0.85)',
      neutral: 'rgba(255, 255, 255, 0.35)',
    },
  },
  radii: {
    sm: '8px',
    md: '14px',
    full: '999px',
  },
  typography: {
    sans: "'Inter', 'Segoe UI', system-ui, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
  },
} as const;

/** CSS custom properties injected by the canvas renderer root. */
export function canvasDesignCssVariables(): Record<string, string> {
  return {
    '--canvas-background': CanvasDesignTokens.colors.surface.background,
    '--canvas-card': CanvasDesignTokens.colors.surface.card,
    '--canvas-elevated': CanvasDesignTokens.colors.surface.elevated,
    '--canvas-border-subtle': CanvasDesignTokens.colors.border.subtle,
    '--canvas-border-default': CanvasDesignTokens.colors.border.default,
    '--canvas-text-primary': CanvasDesignTokens.colors.text.primary,
    '--canvas-text-secondary': CanvasDesignTokens.colors.text.secondary,
    '--canvas-text-muted': CanvasDesignTokens.colors.text.muted,
    '--canvas-font-sans': CanvasDesignTokens.typography.sans,
    '--canvas-font-mono': CanvasDesignTokens.typography.mono,
  };
}
