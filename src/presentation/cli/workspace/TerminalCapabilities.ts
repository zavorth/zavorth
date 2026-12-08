export interface TerminalCapabilityContext {
  readonly width: number;
  readonly colorEnabled: boolean;
  readonly unicodeEnabled: boolean;
}

const ANSI_PATTERN = /\u001b\[[0-9;]*m/g;

export const ANSI = {
  reset: '\u001b[0m',
  bold: '\u001b[1m',
  dim: '\u001b[2m',
  brand: '\u001b[38;2;0;232;143m',
  accent: '\u001b[38;2;96;165;250m',
  success: '\u001b[38;2;52;211;153m',
  warning: '\u001b[38;2;251;191;36m',
  error: '\u001b[38;2;248;113;113m',
  muted: '\u001b[38;2;148;163;184m',
  violet: '\u001b[38;2;167;139;250m',
  cyan: '\u001b[38;2;34;211;238m',
} as const;

export type CliV2Tone = keyof Omit<typeof ANSI, 'reset' | 'bold' | 'dim'>;

/** Resolves safe terminal capabilities from runtime environment without side effects. */
export function resolveTerminalCapabilities(
  overrides: Partial<TerminalCapabilityContext> = {},
): TerminalCapabilityContext {
  const defaultWidth = Number(process.stdout?.columns || 100);
  const width = Math.max(40, Math.min(200, overrides.width ?? defaultWidth));
  const ttyHasColor =
    typeof process.stdout?.hasColors === 'function'
      ? process.stdout.hasColors()
      : Boolean(process.stdout?.isTTY);
  const colorEnabled = overrides.colorEnabled ?? ttyHasColor;
  const unicodeEnabled = overrides.unicodeEnabled ?? true;
  return { width, colorEnabled, unicodeEnabled };
}

export function paint(
  text: string,
  code: string,
  ctx: TerminalCapabilityContext,
): string {
  if (!ctx.colorEnabled) return text;
  return `${code}${text}${ANSI.reset}`;
}

export function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, '');
}

export function visibleLength(text: string): number {
  return stripAnsi(text).length;
}

export function truncateVisible(text: string, maxWidth: number, unicode: boolean): string {
  if (maxWidth <= 1) return '';
  if (text.length <= maxWidth) return text;
  const ellipsis = unicode ? '…' : '...';
  const cut = Math.max(1, maxWidth - ellipsis.length);
  return `${text.slice(0, cut)}${ellipsis}`;
}
