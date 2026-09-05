import type { ThemeTokens } from '../../shell/ports.js';

export interface MermaidRenderTheme {
  readonly dark: boolean;
  readonly background: string;
  readonly foreground: string;
  readonly muted: string;
  readonly accent: string;
  readonly fontFamily: string;
}

export interface DiagramRendererPort {
  renderSvg(source: string, theme: MermaidRenderTheme): Promise<string>;
  readonly available: boolean;
}

export function toMermaidTheme(tokens: ThemeTokens): MermaidRenderTheme {
  return {
    dark: tokens.dark,
    background: tokens.card,
    foreground: tokens.text,
    muted: tokens.muted,
    accent: tokens.accent,
    fontFamily: tokens.fontBody,
  };
}

type MermaidApi = {
  initialize(options: Record<string, unknown>): void;
  render(id: string, source: string): Promise<{ svg: string }>;
};

let cachedApi: MermaidApi | null = null;
let failedLoad = false;

/**
 * Lazy mermaid renderer. The `mermaid` package loads only when the first
 * diagram renders (dedicated Vite chunk); failures degrade to the
 * fenced-source fallback in the diagram element.
 */
export function createLazyMermaidRenderer(): DiagramRendererPort {
  return {
    get available(): boolean {
      return !failedLoad;
    },
    renderSvg: async (source: string, theme: MermaidRenderTheme): Promise<string> => {
      if (!cachedApi) {
        try {
          const module = await import('mermaid');
          const api = (module.default ?? module) as Partial<MermaidApi>;
          if (typeof api.initialize !== 'function' || typeof api.render !== 'function') {
            throw new Error('mermaid-incompatible');
          }
          api.initialize({
            startOnLoad: false,
            theme: theme.dark ? 'dark' : 'neutral',
            securityLevel: 'strict',
            fontFamily: theme.fontFamily,
          });
          cachedApi = api as MermaidApi;
        } catch {
          failedLoad = true;
          throw new Error('mermaid-unavailable');
        }
      }
      const id = `zv-mermaid-${Math.abs(hashString(source)).toString(36)}`;
      const result = await cachedApi.render(id, source);
      return result.svg;
    },
  };
}

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return hash;
}

/**
 * Strips active content from renderer SVG before DOM insertion. Mermaid runs
 * at securityLevel strict, but SVGElement.innerHTML assignments bypass the
 * shell HTML sanitizer (which unwraps unknown SVG tags), so event handlers,
 * scripts and javascript: targets are removed here instead.
 */
export function sanitizeDiagramSvg(svg: string): string {
  return String(svg || '')
    .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*("|\')\s*javascript:[^"']*("|\')/gi, '$1=$2#$3');
}
