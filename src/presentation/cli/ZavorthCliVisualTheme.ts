/**
 * Zavorth CLI Visual Theme
 * 
 * Provides color constants and tone utilities for CLI rendering.
 * Minimal stub for deployments without full CLI visual theme.
 */

const COLORS = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
};

const TONE_COLORS: Record<string, string> = {
  success: '\x1b[32m',
  danger: '\x1b[31m',
  warning: '\x1b[33m',
  info: '\x1b[36m',
  brand: '\x1b[35m',
};

export const TerminalTheme = {
  colors: COLORS,
  tone: TONE_COLORS,
};

export function paintCliTone(text: string, tone: 'success' | 'danger' | 'warning' | 'info' | 'brand'): string {
  const colors: Record<string, string> = {
    success: '\x1b[32m',
    danger: '\x1b[31m',
    warning: '\x1b[33m',
    info: '\x1b[36m',
    brand: '\x1b[35m',
  };
  const color = colors[tone] || '\x1b[0m';
  return `${color}${text}\x1b[0m`;
}