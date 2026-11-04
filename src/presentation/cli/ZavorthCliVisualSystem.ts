/**
 * Zavorth CLI Visual System
 * 
 * Provides terminal UI rendering components for CLI screens.
 * Minimal stub for deployments without full CLI visual system.
 */

export interface CliVisualPanel {
  title: string;
  tone: 'success' | 'danger' | 'warning' | 'info' | 'brand';
  lines: string[];
}

export interface CliVisualScreenOptions {
  eyebrow?: string;
  title: string;
  summary?: string;
  panels: CliVisualPanel[];
  mode?: 'compact' | 'detailed';
}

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
  success: COLORS.green,
  danger: COLORS.red,
  warning: COLORS.yellow,
  info: COLORS.cyan,
  brand: COLORS.magenta,
};

const COLORS_OBJ = {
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

export function paintCliTone(text: string, tone: 'success' | 'danger' | 'warning' | 'info' | 'brand'): string {
  const color = TONE_COLORS[tone] || COLORS_OBJ.reset;
  return `${color}${text}${COLORS_OBJ.reset}`;
}

export function renderCliScreen(options: {
  eyebrow?: string;
  title: string;
  summary?: string;
  panels: Array<{
    title: string;
    tone: 'success' | 'danger' | 'warning' | 'info' | 'brand';
    lines: string[];
  }>;
  mode?: 'compact' | 'detailed';
}): string {
  const { eyebrow, title, summary, panels, mode = 'compact' } = options;
  
  const lines: string[] = [];
  
  if (eyebrow) {
    lines.push(`${COLORS_OBJ.dim}${eyebrow}${COLORS_OBJ.reset}`);
  }
  
  lines.push(`${COLORS_OBJ.bold}${COLORS_OBJ.magenta}${title}${COLORS_OBJ.reset}`);
  
  if (summary) {
    lines.push(summary);
  }
  
  lines.push('');
  
  for (const panel of panels) {
    const color = TONE_COLORS[panel.tone] || COLORS_OBJ.reset;
    lines.push(`${color}${panel.title}${COLORS_OBJ.reset}`);
    
    for (const line of panel.lines) {
      lines.push(`  ${line}`);
    }
    lines.push('');
  }
  
  return lines.join('\n');
}

export function renderCliPanel(panel: {
  title: string;
  tone: 'success' | 'danger' | 'warning' | 'info' | 'brand';
  lines: string[];
}): string {
  const color = TONE_COLORS[panel.tone] || COLORS_OBJ.reset;
  const lines = [`${color}${panel.title}${COLORS_OBJ.reset}`];
  
  for (const line of panel.lines) {
    lines.push(`  ${line}`);
  }
  
  return lines.join('\n');
}