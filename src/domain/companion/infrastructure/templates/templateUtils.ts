import type { PrismWidgetSize } from '../../contracts/IPrismTemplateRepository.js';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '\u0026amp;')
    .replace(/</g, '\u0026lt;')
    .replace(/>/g, '\u0026gt;')
    .replace(/"/g, '\u0026quot;')
    .replace(/'/g, '\u0026#039;');
}

export function safeJsonScript(data: unknown): string {
  return JSON.stringify(data).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '\\u003c!--');
}

export function resolveSizeHeight(size?: PrismWidgetSize | string): number {
  switch (size) {
    case 'compact': case 'sm': return 180;
    case 'expanded': case 'lg': case 'xl': case 'full': return 520;
    default: return 320;
  }
}

export function getBasePrismStyles(): string {
  return `
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; width: 100%; min-height: 100%; background: transparent; color: var(--text-primary); font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 14px; line-height: 1.5; }
:root {
  --bg-surface: #161d27;
  --bg-raised: #1c2532;
  --text-primary: #f0f6fc;
  --text-secondary: #8b949e;
  --text-muted: #6e7681;
  --accent-color: #58a6ff;
  --accent-bg: rgba(88,166,255,0.1);
  --border-subtle: rgba(240,246,252,0.1);
  --success: #3fb950;
  --warning: #d29922;
  --danger: #f85149;
  --info: #58a6ff;
}
[data-theme="light"] {
  --bg-surface: #ffffff;
  --bg-raised: #f6f8fa;
  --text-primary: #1f2328;
  --text-secondary: #656d76;
  --text-muted: #8b949e;
  --accent-color: #0969da;
  --accent-bg: rgba(9,105,218,0.08);
  --border-subtle: rgba(31,35,40,0.1);
}
.prism-container { padding: 0; }
.prism-header { font-weight: 600; font-size: 13px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 12px; }
.prism-footer { margin-top: 12px; font-size: 11px; color: var(--text-muted); }
@media (prefers-color-scheme: light) { :root { --bg-surface:#fff; --bg-raised:#f6f8fa; --text-primary:#1f2328; --text-secondary:#656d76; --accent-color:#0969da; --border-subtle:rgba(31,35,40,0.1); } }
`;
}
