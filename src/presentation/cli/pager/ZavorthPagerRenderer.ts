import { paintCliTone } from '../ZavorthCliVisualTheme.js';
import {
  pagerCurrentPage,
  pagerTotalPages,
  pagerVisibleLines,
  type ZavorthPagerState,
} from './ZavorthPagerService.js';

export function renderPagerFrame(state: ZavorthPagerState, title: string): string {
  const width = Number(process.stdout?.columns || 80);
  const header = [
    paintCliTone(title, 'brand'),
    paintCliTone(
      `  ${pagerCurrentPage(state)}/${pagerTotalPages(state)}  ${state.lines.length} lines`,
      'muted',
    ),
    state.query ? paintCliTone(`  /${state.query}`, 'info') : '',
  ]
    .filter(Boolean)
    .join('');

  const body = pagerVisibleLines(state).join('\n');
  const footer = paintCliTone(
    '↑/k up · ↓/j down · PgUp/PgDn pages · g top · end bottom · / search · q quit',
    'muted',
  );
  const paddedFooter = footer + ' '.repeat(Math.max(0, width - footer.length));
  return [header, body, paddedFooter].join('\n');
}

export function renderPagerStatic(lines: string[], title: string, height = 20): string {
  const state: ZavorthPagerState = { lines, topLine: 0, height, query: null };
  return renderPagerFrame(state, title);
}