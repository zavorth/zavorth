import {
  applyZavorthCliTheme,
  getActiveZavorthCliTheme,
  listZavorthCliThemes,
  paintWithTheme,
  type ZavorthCliTheme,
} from './ZavorthThemeRegistry.js';
import { paintCliTone, paintCliBadge } from '../ZavorthCliVisualTheme.js';

const RESET = '\u001b[0m';

function renderThemePreview(theme: ZavorthCliTheme): string {
  const samples = [
    { label: 'brand', tone: 'brand' as const },
    { label: 'accent', tone: 'accent' as const },
    { label: 'info', tone: 'info' as const },
    { label: 'success', tone: 'success' as const },
    { label: 'warning', tone: 'warning' as const },
    { label: 'danger', tone: 'danger' as const },
  ];
  return samples
    .map((s) => `${theme.colors[s.tone]}■■■${RESET}`)
    .join(' ');
}

export function renderThemeList(): string {
  const active = getActiveZavorthCliTheme();
  const themes = listZavorthCliThemes();
  const lines: string[] = [''];
  lines.push(paintCliTone('Zavorth CLI Themes', 'brand'));
  lines.push(paintCliTone('══════════════════', 'muted'));
  lines.push(`Active: ${paintCliBadge(active.name, 'brand')}`);
  lines.push('');
  for (const theme of themes) {
    const marker = theme.id === active.id ? paintCliTone('●', 'success') : paintCliTone('○', 'muted');
    const name = `${theme.name} (${theme.id})`.padEnd(34);
    const desc = theme.description.padEnd(44);
    const preview = renderThemePreview(theme);
    lines.push(`  ${marker} ${name} ${desc} ${preview}`);
  }
  lines.push('');
  lines.push(paintCliTone(`Switch with: theme <name> (e.g. theme ocean)`, 'muted'));
  lines.push('');
  return lines.join('\n');
}

export function renderThemeApplied(themeId: string): string {
  const theme = applyZavorthCliTheme(themeId);
  if (!theme) {
    const valid = listZavorthCliThemes().map((t) => t.id).join(', ');
    return paintCliTone(`Unknown theme "${themeId}". Available: ${valid}`, 'warning');
  }
  return [
    '',
    `${paintCliTone('✔', 'success')} Theme applied: ${paintWithTheme(theme, 'brandBright', theme.name)}`,
    renderThemePreview(theme),
    '',
  ].join('\n');
}