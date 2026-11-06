import { getPaletteEntries, searchPalette } from './ZavorthCliCommandPaletteService.js';
import { paintCliTone, paintCliBadge } from '../ZavorthCliVisualTheme.js';

function renderPaletteTable(results: ReturnType<typeof searchPalette>): string {
  if (results.length === 0) return paintCliTone('No matching commands found.', 'warning');
  const maxCmdLen = Math.max(10, ...results.map((r) => r.entry.command.length));
  const maxTitleLen = Math.max(10, ...results.map((r) => r.entry.title.length));
  const lines: string[] = [''];
  lines.push(`  ${'Command'.padEnd(maxCmdLen)}  ${'Title'.padEnd(maxTitleLen)}  Description`);
  lines.push(`  ${'─'.repeat(maxCmdLen)}  ${'─'.repeat(maxTitleLen)}  ${'─'.repeat(40)}`);
  for (const { entry } of results) {
    const cmd = paintCliTone(entry.command.padEnd(maxCmdLen), 'brand');
    const title = entry.title.padEnd(maxTitleLen);
    const desc = entry.description || '';
    lines.push(`  ${cmd}  ${title}  ${desc}`);
  }
  lines.push('');
  return lines.join('\n');
}

export function renderPaletteHelp(): string {
  return [
    '',
    paintCliTone('Command Palette', 'brand'),
    paintCliTone('───────────────', 'muted'),
    '',
    `Press ${paintCliBadge('Ctrl+K', 'accent')} to open the interactive palette (Ink).`,
    `Type ${paintCliBadge('palette', 'info')} or ${paintCliTone('/palette', 'muted')} to search commands.`,
    '',
  ].join('\n');
}

export function renderPaletteSearch(query: string): string {
  const results = searchPalette(query);
  return results.length > 0
    ? renderPaletteTable(results)
    : paintCliTone(`No commands match "${query}". Try a shorter term.`, 'warning');
}

export function renderPaletteAllCategories(): string {
  const entries = getPaletteEntries();
  const categories = new Map<string, typeof entries>();
  for (const entry of entries) {
    const current = categories.get(entry.category) || [];
    current.push(entry);
    categories.set(entry.category, current);
  }
  const lines: string[] = [''];
  lines.push(paintCliTone('All Commands', 'brand'));
  lines.push(paintCliTone('════════════', 'muted'));
  lines.push('');
  for (const [name, catEntries] of categories) {
    lines.push(`  ${paintCliTone(name, 'info')}`);
    for (const entry of catEntries) {
      const cmd = paintCliTone(entry.command, 'brand');
      const desc = entry.description ? `  ${entry.description}` : '';
      lines.push(`    ${cmd}${desc}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}