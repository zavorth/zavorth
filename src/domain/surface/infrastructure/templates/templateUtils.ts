import type { PrismWidgetSize } from '../../application/contracts/IPrismTemplateRepository.js';

/**
 * Escapes characters that are dangerous in HTML attribute or content context.
 */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Safely serializes data to JSON for embedding within an inline <script> block,
 * replacing '</script>' sequences to prevent script tag injection / closing.
 */
export function safeJsonScript(data: unknown): string {
  return JSON.stringify(data ?? null).replace(/<\/script/gi, '<\\/script');
}

/**
 * Resolves standard pixel height from a Prism widget size enum.
 */
export function resolveSizeHeight(size?: PrismWidgetSize, fallback = 320): number {
  switch (size) {
    case 'compact':
    case 'sm':
      return 180;
    case 'expanded':
    case 'lg':
      return 480;
    case 'xl':
    case 'full':
      return 620;
    case 'md':
    case 'inline':
    default:
      return fallback;
  }
}

/**
 * Common modern CSS styling variables and resets for Prism widgets.
 * Designed to adapt smoothly to Zavorth host themes (Dark / Light / OLED).
 */
export function getBasePrismStyles(): string {
  return `
    :root {
      --prism-bg: var(--bg-surface, #0f141c);
      --prism-surface: var(--bg-elevated, #161d27);
      --prism-surface-hover: var(--bg-hover, #1d2633);
      --prism-border: var(--border-color, rgba(255, 255, 255, 0.08));
      --prism-border-focus: var(--border-accent, #388bfd);
      --prism-text: var(--text-primary, #f0f6fc);
      --prism-text-muted: var(--text-secondary, #8b949e);
      --prism-accent: var(--accent-color, #2f81f7);
      --prism-accent-glow: rgba(47, 129, 247, 0.25);
      --prism-success: #238636;
      --prism-success-glow: rgba(35, 134, 54, 0.25);
      --prism-warning: #9e6a03;
      --prism-warning-glow: rgba(158, 106, 3, 0.25);
      --prism-danger: #da3633;
      --prism-danger-glow: rgba(218, 54, 51, 0.25);
      --prism-font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      --prism-radius: 8px;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      background-color: var(--prism-bg);
      color: var(--prism-text);
      font-family: var(--prism-font);
      font-size: 13px;
      line-height: 1.5;
      padding: 12px;
      overflow-x: hidden;
      -webkit-font-smoothing: antialiased;
    }

    .prism-container {
      background: var(--prism-surface);
      border: 1px solid var(--prism-border);
      border-radius: var(--prism-radius);
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      transition: border-color 0.15s ease;
    }

    .prism-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      border-bottom: 1px solid var(--prism-border);
      padding-bottom: 8px;
    }

    .prism-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--prism-text);
      letter-spacing: -0.2px;
    }

    .prism-subtitle {
      font-size: 12px;
      color: var(--prism-text-muted);
    }

    .prism-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 500;
      padding: 2px 7px;
      border-radius: 12px;
      border: 1px solid transparent;
    }

    .prism-badge-neutral {
      background: rgba(255, 255, 255, 0.05);
      color: var(--prism-text-muted);
      border-color: var(--prism-border);
    }

    .prism-badge-success {
      background: var(--prism-success-glow);
      color: #3fb950;
      border-color: rgba(63, 185, 80, 0.4);
    }

    .prism-badge-warning {
      background: var(--prism-warning-glow);
      color: #d29922;
      border-color: rgba(210, 153, 34, 0.4);
    }

    .prism-badge-danger {
      background: var(--prism-danger-glow);
      color: #f85149;
      border-color: rgba(248, 81, 73, 0.4);
    }

    .prism-badge-info {
      background: var(--prism-accent-glow);
      color: #58a6ff;
      border-color: rgba(88, 166, 255, 0.4);
    }
  `.trim();
}

export { createPrismStateBridgeScript, type PrismStateBridgeScriptOptions } from './prismStateBridgeScript.js';

