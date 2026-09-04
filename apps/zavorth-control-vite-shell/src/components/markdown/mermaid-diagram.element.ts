import { escapeHtml, sanitizeRenderedHtml } from '../../html-utils.js';
import type { ClipboardPort, I18nPort, ThemeTokensPort } from '../../shell/ports.js';
import { toMermaidTheme, type DiagramRendererPort } from './diagram-renderer.port.js';

export interface MermaidDiagramOptions {
  readonly source: string;
  readonly renderer: DiagramRendererPort;
  readonly theme: ThemeTokensPort;
  readonly i18n: I18nPort;
  readonly clipboard: ClipboardPort;
  readonly cacheLimit?: number;
}

type DiagramState = 'pending' | 'ready' | 'failed';

const svgCache = new Map<string, Promise<string>>();
const DEFAULT_CACHE_LIMIT = 16;

function cacheKey(source: string, dark: boolean): string {
  return `${dark ? 'dark' : 'light'}:${source}`;
}

function remember(key: string, pending: Promise<string>, limit: number): Promise<string> {
  svgCache.set(key, pending);
  while (svgCache.size > limit) {
    const oldest = svgCache.keys().next().value;
    if (oldest === undefined) break;
    svgCache.delete(oldest);
  }
  pending.catch(() => {
    if (svgCache.get(key) === pending) svgCache.delete(key);
  });
  return pending;
}

const ELEMENT_TAG = 'zv-mermaid-diagram';

class ZavorthMermaidDiagramElement extends HTMLElement {
  private options: MermaidDiagramOptions | null = null;
  private state: DiagramState = 'pending';
  private svg: string | null = null;
  private themeQuery: MediaQueryList | null = null;
  private onThemeChange: (() => void) | null = null;

  public configure(options: MermaidDiagramOptions): void {
    this.options = options;
    this.paint();
    void this.render();
  }

  public get diagramState(): DiagramState {
    return this.state;
  }

  public disconnectedCallback(): void {
    if (this.themeQuery && this.onThemeChange) {
      try {
        this.themeQuery.removeEventListener('change', this.onThemeChange);
      } catch {
        return;
      }
    }
  }

  private async render(): Promise<void> {
    if (!this.options) return;
    const { source, renderer, theme } = this.options;
    const tokens = theme.getTokens();
    const key = cacheKey(source, tokens.dark);
    const limit = this.options.cacheLimit ?? DEFAULT_CACHE_LIMIT;
    try {
      const cached = svgCache.get(key) ?? remember(key, renderer.renderSvg(source, toMermaidTheme(tokens)), limit);
      this.svg = await cached;
      this.state = 'ready';
    } catch {
      this.svg = null;
      this.state = 'failed';
    }
    this.paint();
  }

  private paint(): void {
    if (!this.options) return;
    const { source, i18n } = this.options;
    if (this.state === 'ready' && this.svg) {
      this.innerHTML = sanitizeRenderedHtml(
        `<div class="zv-diagram">${this.svg}</div><button type="button" data-zv-diagram-copy>${escapeHtml(i18n.translate('diagram.copy', 'Copy source'))}</button>`,
      );
      return;
    }
    if (this.state === 'failed') {
      this.innerHTML = sanitizeRenderedHtml(
        `<div class="zv-diagram-fallback"><pre>${escapeHtml(source)}</pre><button type="button" data-zv-diagram-copy>${escapeHtml(i18n.translate('diagram.copy', 'Copy source'))}</button></div>`,
      );
      return;
    }
    this.textContent = i18n.translate('diagram.loading', 'Rendering diagram…');
  }
}

export function defineZavorthMermaidDiagram(): void {
  if (typeof customElements !== 'undefined' && !customElements.get(ELEMENT_TAG)) {
    customElements.define(ELEMENT_TAG, ZavorthMermaidDiagramElement);
  }
}

export function mountMermaidDiagram(host: HTMLElement, options: MermaidDiagramOptions): ZavorthMermaidDiagramElement {
  defineZavorthMermaidDiagram();
  const node = document.createElement(ELEMENT_TAG) as ZavorthMermaidDiagramElement;
  host.appendChild(node);
  node.configure(options);
  return node;
}

export function bindDiagramCopyAction(root: HTMLElement, clipboard: ClipboardPort, readSource: () => string): () => void {
  const onClick = (event: Event): void => {
    const target = event.target instanceof HTMLElement ? event.target.closest('[data-zv-diagram-copy]') : null;
    if (!target) return;
    void clipboard.copy(readSource()).catch(() => undefined);
  };
  root.addEventListener('click', onClick);
  return (): void => root.removeEventListener('click', onClick);
}
