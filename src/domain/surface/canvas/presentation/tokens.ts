/**
 * CanvasBedsTokens — Beds Design System tokens for the Z-Canvas renderer
 * (Marco G6). Single source of truth for the presentation layer's surfaces,
 * borders, radii and typography. Values are exposed BOTH as CSS custom
 * properties (for host-app theming) and as typed constants.
 */

export const CanvasBedsTokens = {
  color: {
    background: '#191919',
    card: '#202020',
    elevated: '#272727',
    borderSubtle: 'rgba(255, 255, 255, 0.06)',
    borderStrong: 'rgba(255, 255, 255, 0.12)',
    textPrimary: 'rgba(255, 255, 255, 0.92)',
    textSecondary: 'rgba(255, 255, 255, 0.6)',
    textMuted: 'rgba(255, 255, 255, 0.4)',
    warning: 'rgba(255, 176, 32, 0.14)',
    warningBorder: 'rgba(255, 176, 32, 0.4)',
    positive: 'rgba(84, 214, 144, 0.85)',
    negative: 'rgba(255, 107, 107, 0.85)',
    neutral: 'rgba(255, 255, 255, 0.35)',
  },
  radius: {
    sm: '8px',
    md: '14px',
    pill: '999px',
  },
  font: {
    sans: "'Inter', 'Segoe UI', system-ui, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
  },
} as const;

/** CSS custom properties injected by the canvas renderer root. */
export function canvasBedsCssVariables(): Record<string, string> {
  return {
    '--canvas-background': CanvasBedsTokens.color.background,
    '--canvas-card': CanvasBedsTokens.color.card,
    '--canvas-elevated': CanvasBedsTokens.color.elevated,
    '--canvas-border-subtle': CanvasBedsTokens.color.borderSubtle,
    '--canvas-border-strong': CanvasBedsTokens.color.borderStrong,
    '--canvas-text-primary': CanvasBedsTokens.color.textPrimary,
    '--canvas-text-secondary': CanvasBedsTokens.color.textSecondary,
    '--canvas-text-muted': CanvasBedsTokens.color.textMuted,
    '--canvas-font-sans': CanvasBedsTokens.font.sans,
    '--canvas-font-mono': CanvasBedsTokens.font.mono,
  };
}
