import { paintCliTone, isCliColorEnabled } from '../ZavorthCliVisualTheme.js';
import { getActiveZavorthCliTheme } from '../theme/ZavorthThemeRegistry.js';
import type { ZavorthStatusLineSnapshot } from './ZavorthStatusLineService.js';

const RESET = '\u001b[0m';

export function renderStatusLine(snapshot: ZavorthStatusLineSnapshot, width?: number): string {
  const terminalWidth = width || Number(process.stdout?.columns || 80);
  const colored = isCliColorEnabled();
  const theme = getActiveZavorthCliTheme();
  const parts = snapshot.segments.map((segment) => {
    const label = colored ? `${theme.colors[segment.tone]}${segment.label}${RESET}` : segment.label;
    return `${label} ${segment.value}`;
  });
  const separator = colored ? paintCliTone(' │ ', 'muted') : ' | ';
  const content = ` ${parts.join(separator)} `;
  // eslint-disable-next-line no-control-regex
  const visibleLength = content.replace(/\u001b\[[0-9;]*m/g, '').length;
  const padding = Math.max(0, terminalWidth - visibleLength);
  return `${content}${' '.repeat(padding)}`;
}

export function renderStatusLineHint(snapshot: ZavorthStatusLineSnapshot): string {
  const hint = `${paintCliTone('Ctrl+K', 'brand')} palette ${paintCliTone('Ctrl+T', 'brand')} theme ${paintCliTone('Ctrl+P', 'brand')} pager`;
  return `${hint} ${paintCliTone(`│ animations: ${snapshot.animationsEnabled ? 'on' : 'off'}`, 'muted')}`;
}