import { createSignal, createEffect, Show, onCleanup } from 'solid-js';
import { isServer } from 'solid-js/web';
import { useI18n } from '../context/i18n.js';

export interface MermaidRendererProps {
  readonly code: string;
  readonly title?: string;
  readonly id?: string;
  readonly onOpenInStudio?: (code: string) => void;
  readonly class?: string;
}

interface MermaidApi {
  initialize(config: Record<string, unknown>): void;
  render(id: string, text: string): Promise<{ svg: string }>;
}

let mermaidInstance: MermaidApi | null = null;
let mermaidInitPromise: Promise<MermaidApi | null> | null = null;

async function getMermaidInstance(): Promise<MermaidApi | null> {
  if (isServer) return null;
  if (mermaidInstance) return mermaidInstance;
  if (mermaidInitPromise) return mermaidInitPromise;

  mermaidInitPromise = (async () => {
    try {
      const mod = await import('mermaid');
      const api: MermaidApi = (mod.default ?? mod) as unknown as MermaidApi;
      api.initialize({
        startOnLoad: false,
        theme: 'base',
        themeVariables: {
          darkMode: true,
          background: '#070707',
          primaryColor: '#0d1424',
          primaryTextColor: '#e2e8f0',
          primaryBorderColor: 'rgba(255, 255, 255, 0.15)',
          lineColor: '#f5b51b',
          secondaryColor: '#1e293b',
          tertiaryColor: '#0a0f1d',
          nodeBorder: '#f5b51b',
          clusterBkg: '#0a0f1d',
          clusterBorder: 'rgba(255, 255, 255, 0.1)',
          titleColor: '#f5b51b',
          edgeLabelBackground: '#0d1424',
        },
        securityLevel: 'loose',
        fontFamily: 'inherit',
      });
      mermaidInstance = api;
      return api;
    } catch {
      return null;
    }
  })();

  return mermaidInitPromise;
}

export function MermaidRenderer(props: MermaidRendererProps) {
  const i18n = useI18n();
  const [svgHtml, setSvgHtml] = createSignal<string>('');
  const [renderError, setRenderError] = createSignal<string | null>(null);
  const [isLoading, setIsLoading] = createSignal<boolean>(true);
  const [copied, setCopied] = createSignal<boolean>(false);
  const [isModalOpen, setIsModalOpen] = createSignal<boolean>(false);
  const [modalZoom, setModalZoom] = createSignal<number>(1.0);

  const elementId = () => props.id ?? `mermaid-${Math.random().toString(36).substring(2, 9)}`;

  const t = (key: string, fallback: string): string => {
    try {
      const val = i18n.t(key);
      if (val && val !== key) return val;
    } catch {
      // Fallback
    }
    return fallback;
  };

  createEffect(() => {
    const rawCode = props.code.trim();
    if (!rawCode || isServer) return;

    setIsLoading(true);
    setRenderError(null);

    getMermaidInstance().then(async (api) => {
      if (!api) {
        setIsLoading(false);
        setRenderError('Mermaid renderer is not available in this environment.');
        return;
      }

      try {
        const renderId = `m-${elementId()}`;
        const { svg } = await api.render(renderId, rawCode);
        setSvgHtml(svg);
        setIsLoading(false);
      } catch (err) {
        setIsLoading(false);
        const msg = err instanceof Error ? err.message : String(err);
        setRenderError(msg);
      }
    });
  });

  const handleCopySvg = async () => {
    const svg = svgHtml();
    if (!svg || isServer) return;
    try {
      await navigator.clipboard.writeText(svg);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleOpenInStudio = () => {
    if (props.onOpenInStudio) {
      props.onOpenInStudio(props.code);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('zavorth:open-studio-artifact', {
          detail: {
            code: props.code,
            type: 'mermaid',
            title: props.title ?? 'Mermaid Diagram',
          },
        }),
      );
    }
  };

  return (
    <div
      class={`zv-mermaid-container group relative my-4 border border-white/10 rounded-lg bg-[#070707] overflow-hidden ${props.class || ''}`}
      role="region"
      aria-label={t('workbench.mermaid.diagramRendered', 'Architecture Diagram')}
    >
      {/* Top Discreet Hover Utility Bar */}
      <div className="zv-mermaid-actions absolute top-2 right-2 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-10 bg-[#0d1424]/90 backdrop-blur-sm border border-white/10 rounded-md p-1 shadow-lg">
        <button
          type="button"
          onClick={handleCopySvg}
          className="px-2 py-0.5 text-[11px] rounded hover:bg-white/10 text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
          title={t('workbench.mermaid.copySvg', 'Copy SVG')}
          aria-label={t('workbench.mermaid.copySvg', 'Copy SVG')}
        >
          {copied() ? '✓' : '⧉'}
          <span>{copied() ? t('workbench.mermaid.copiedSvg', 'Copied') : t('workbench.mermaid.copySvg', 'Copy SVG')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setModalZoom(1.0);
            setIsModalOpen(true);
          }}
          className="px-2 py-0.5 text-[11px] rounded hover:bg-white/10 text-muted-foreground hover:text-foreground transition-colors"
          title={t('workbench.mermaid.zoomPan', 'Zoom & Pan')}
          aria-label={t('workbench.mermaid.zoomPan', 'Zoom & Pan')}
        >
          🔍
        </button>

        <button
          type="button"
          onClick={handleOpenInStudio}
          className="px-2 py-0.5 text-[11px] rounded bg-[#f5b51b]/10 text-[#f5b51b] hover:bg-[#f5b51b]/20 transition-colors font-medium"
          title={t('workbench.mermaid.openInStudio', 'Open in Studio')}
          aria-label={t('workbench.mermaid.openInStudio', 'Open in Studio')}
        >
          🎨 {t('workbench.mermaid.openInStudio', 'Studio')}
        </button>
      </div>

      {/* Main Diagram Viewport */}
      <div className="zv-mermaid-viewport p-4 overflow-x-auto flex justify-center items-center min-h-[140px]">
        <Show when={isLoading()}>
          <div className="flex items-center gap-2 text-muted-foreground text-xs animate-pulse">
            <span className="w-4 h-4 border-2 border-[#f5b51b] border-t-transparent rounded-full animate-spin" />
            <span>Rendering diagram...</span>
          </div>
        </Show>

        <Show when={renderError()}>
          <div className="text-left w-full p-3 bg-rose-950/30 border border-rose-500/30 rounded text-xs text-rose-300">
            <div className="font-semibold mb-1">Mermaid Syntax Error</div>
            <pre className="text-[11px] font-mono whitespace-pre-wrap opacity-80 mb-2">{renderError()}</pre>
            <details className="text-[11px] text-muted-foreground">
              <summary className="cursor-pointer hover:text-foreground">View Raw Source</summary>
              <pre className="p-2 mt-1 bg-black/50 rounded font-mono text-[10px] overflow-x-auto">{props.code}</pre>
            </details>
          </div>
        </Show>

        <Show when={!isLoading() && !renderError() && svgHtml()}>
          <div
            className="zv-mermaid-svg-wrapper w-full flex justify-center [&>svg]:max-w-full [&>svg]:h-auto"
            innerHTML={svgHtml()}
          />
        </Show>
      </div>

      {/* Zoom / Pan Fullscreen Lightbox Modal */}
      <Show when={isModalOpen()}>
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col p-6 animate-fade-in"
          role="dialog"
          aria-modal="true"
        >
          <header className="flex items-center justify-between pb-4 border-b border-white/10 select-none">
            <div className="flex items-center gap-2">
              <span className="text-[#f5b51b] font-bold">Mermaid</span>
              <span className="text-sm font-semibold">{props.title ?? 'Diagram Inspector'}</span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setModalZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(1))))}
                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20"
              >
                －
              </button>
              <span className="font-mono px-2">{Math.round(modalZoom() * 100)}%</span>
              <button
                type="button"
                onClick={() => setModalZoom((z) => Math.min(3.0, Number((z + 0.2).toFixed(1))))}
                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20"
              >
                ＋
              </button>
              <button
                type="button"
                onClick={() => setModalZoom(1.0)}
                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[#f5b51b]"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded hover:bg-white/10 text-muted-foreground hover:text-foreground ml-3"
                title="Close"
              >
                ✕
              </button>
            </div>
          </header>

          <div className="flex-1 overflow-auto flex items-center justify-center p-8">
            <div
              style={{
                transform: `scale(${modalZoom()})`,
                'transform-origin': 'center center',
                transition: 'transform 0.15s ease-out',
              }}
              innerHTML={svgHtml()}
            />
          </div>
        </div>
      </Show>
    </div>
  );
}
