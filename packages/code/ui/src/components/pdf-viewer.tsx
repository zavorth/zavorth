import { createSignal, createEffect, onCleanup, Show, For, onMount } from 'solid-js';
import { isServer } from 'solid-js/web';
import { useI18n } from '../context/i18n.js';

export interface PdfViewerProps {
  readonly url?: string;
  readonly bytes?: Uint8Array | ArrayBuffer;
  readonly fileName?: string;
  readonly initialPage?: number;
  readonly initialZoom?: number;
  readonly onClose?: () => void;
  readonly onMaximize?: () => void;
  readonly class?: string;
}

interface PdfPageProxy {
  readonly pageNumber: number;
  getViewport(params: { scale: number }): { width: number; height: number };
  render(params: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
  }): { promise: Promise<void> };
  getTextContent?(): Promise<{ items: Array<{ str?: string }> }>;
}

interface PdfDocumentProxy {
  readonly numPages: number;
  getPage(pageNumber: number): Promise<PdfPageProxy>;
  destroy?(): Promise<void>;
}

interface PdfJsLib {
  getDocument(src: { data?: Uint8Array | ArrayBuffer; url?: string }): {
    promise: Promise<PdfDocumentProxy>;
  };
  GlobalWorkerOptions?: {
    workerSrc?: string;
  };
}

export function PdfViewer(props: PdfViewerProps) {
  const i18n = useI18n();
  const [currentPage, setCurrentPage] = createSignal<number>(props.initialPage ?? 1);
  const [totalPages, setTotalPages] = createSignal<number>(1);
  const [zoom, setZoom] = createSignal<number>(props.initialZoom ?? 1.0);
  const [searchQuery, setSearchQuery] = createSignal<string>('');
  const [matchCount, setMatchCount] = createSignal<number>(0);
  const [activeMatchIndex, setActiveMatchIndex] = createSignal<number>(0);
  const [matchingPages, setMatchingPages] = createSignal<number[]>([]);
  const [isLoading, setIsLoading] = createSignal<boolean>(true);
  const [errorMessage, setErrorMessage] = createSignal<string | null>(null);
  const [isSearching, setIsSearching] = createSignal<boolean>(false);

  let canvasContainerRef: HTMLDivElement | undefined;
  let activeCanvasRef: HTMLCanvasElement | undefined;
  let pdfDoc: PdfDocumentProxy | null = null;
  let renderTaskPromise: Promise<void> | null = null;

  const fileName = () => props.fileName ?? 'document.pdf';

  const t = (key: string, fallback: string): string => {
    try {
      const translated = i18n.t(key);
      if (translated && translated !== key) return translated;
    } catch {
      // Fallback to default
    }
    return fallback;
  };

  const loadPdf = async () => {
    if (isServer) return;
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const pdfjs: PdfJsLib = await import('pdfjs-dist/legacy/build/pdf.mjs')
        .catch(async () => import('pdfjs-dist'))
        .catch(() => {
          throw new Error('PDF.js library is not available in the current environment.');
        });

      let src: { data?: Uint8Array | ArrayBuffer; url?: string };
      if (props.bytes) {
        src = { data: props.bytes };
      } else if (props.url) {
        src = { url: props.url };
      } else {
        throw new Error('No PDF data source provided (bytes or url required).');
      }

      const loadingTask = pdfjs.getDocument(src);
      const loadedDoc = await loadingTask.promise;
      pdfDoc = loadedDoc;
      setTotalPages(loadedDoc.numPages);
      setCurrentPage(Math.min(Math.max(1, props.initialPage ?? 1), loadedDoc.numPages));
      setIsLoading(false);
      await renderPage(currentPage());
    } catch (err) {
      setIsLoading(false);
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
    }
  };

  const renderPage = async (pageNumber: number) => {
    if (!pdfDoc || !activeCanvasRef || isServer) return;
    try {
      const page = await pdfDoc.getPage(pageNumber);
      const scale = zoom();
      const viewport = page.getViewport({ scale });

      const canvas = activeCanvasRef;
      const context = canvas.getContext('2d');
      if (!context) return;

      const outputScale = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * outputScale);
      canvas.height = Math.floor(viewport.height * outputScale);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      context.save();
      context.scale(outputScale, outputScale);

      const renderContext = {
        canvasContext: context,
        viewport,
      };

      const task = page.render(renderContext);
      renderTaskPromise = task.promise;
      await renderTaskPromise;
      context.restore();
    } catch (err) {
      if ((err as { name?: string })?.name !== 'RenderingCancelledException') {
        setErrorMessage(err instanceof Error ? err.message : 'Error rendering page.');
      }
    }
  };

  createEffect(() => {
    const page = currentPage();
    const currentZoom = zoom();
    if (pdfDoc && !isLoading()) {
      void renderPage(page);
    }
  });

  createEffect(() => {
    if (props.bytes || props.url) {
      void loadPdf();
    }
  });

  onCleanup(() => {
    if (pdfDoc?.destroy) {
      void pdfDoc.destroy();
    }
    pdfDoc = null;
  });

  const handlePrevPage = () => {
    if (currentPage() > 1) {
      setCurrentPage((p) => p - 1);
    }
  };

  const handleNextPage = () => {
    if (currentPage() < totalPages()) {
      setCurrentPage((p) => p + 1);
    }
  };

  const handleZoomIn = () => {
    setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))));
  };

  const handleZoomOut = () => {
    setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))));
  };

  const handleFitWidth = () => {
    if (!canvasContainerRef || !pdfDoc) return;
    const containerWidth = canvasContainerRef.clientWidth - 48;
    if (containerWidth <= 0) return;
    pdfDoc.getPage(currentPage()).then((page) => {
      const baseViewport = page.getViewport({ scale: 1.0 });
      const newZoom = containerWidth / baseViewport.width;
      setZoom(Math.max(0.5, Math.min(2.0, Number(newZoom.toFixed(2)))));
    }).catch(() => {});
  };

  const handleResetZoom = () => {
    setZoom(1.0);
  };

  const handleSearch = async () => {
    const query = searchQuery().trim().toLowerCase();
    if (!query || !pdfDoc) {
      setMatchingPages([]);
      setMatchCount(0);
      setActiveMatchIndex(0);
      return;
    }

    setIsSearching(true);
    const pagesWithMatches: number[] = [];
    let totalHits = 0;

    try {
      for (let p = 1; p <= pdfDoc.numPages; p++) {
        const page = await pdfDoc.getPage(p);
        if (page.getTextContent) {
          const textContent = await page.getTextContent();
          const pageText = textContent.items.map((i) => i.str || '').join(' ').toLowerCase();
          const matches = pageText.split(query).length - 1;
          if (matches > 0) {
            pagesWithMatches.push(p);
            totalHits += matches;
          }
        }
      }

      setMatchingPages(pagesWithMatches);
      setMatchCount(totalHits);
      if (pagesWithMatches.length > 0) {
        setActiveMatchIndex(1);
        setCurrentPage(pagesWithMatches[0]);
      } else {
        setActiveMatchIndex(0);
      }
    } finally {
      setIsSearching(false);
    }
  };

  const handleNextMatch = () => {
    const matches = matchingPages();
    if (matches.length === 0) return;
    const nextIdx = (activeMatchIndex() % matches.length) + 1;
    setActiveMatchIndex(nextIdx);
    setCurrentPage(matches[nextIdx - 1]);
  };

  const handlePrevMatch = () => {
    const matches = matchingPages();
    if (matches.length === 0) return;
    const prevIdx = activeMatchIndex() <= 1 ? matches.length : activeMatchIndex() - 1;
    setActiveMatchIndex(prevIdx);
    setCurrentPage(matches[prevIdx - 1]);
  };

  return (
    <div
      class={`zv-pdf-viewer flex flex-col h-full w-full bg-[#070707] text-[#e2e8f0] border border-white/10 rounded-lg overflow-hidden select-none ${props.class || ''}`}
      style={{ '--bcc-border': 'rgba(255,255,255,0.1)', '--bcc-panel': '#0d1424', '--bcc-accent': '#f5b51b' }}
      role="region"
      aria-label="PDF Document Viewer"
    >
      {/* Top Controls Toolbar */}
      <header className="zv-pdf-toolbar flex items-center justify-between px-3 py-2 bg-[#0d1424] border-b border-white/10 text-xs">
        {/* Left: Document Info */}
        <div className="flex items-center gap-2">
          <span className="text-[#f5b51b] font-bold">PDF</span>
          <span className="font-semibold truncate max-w-[180px] text-foreground/90" title={fileName()}>
            {fileName()}
          </span>
        </div>

        {/* Center: Page Navigation & Zoom */}
        <div className="flex items-center gap-2">
          {/* Pagination */}
          <button
            type="button"
            onClick={handlePrevPage}
            disabled={currentPage() <= 1}
            className="p-1 rounded hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed text-muted-foreground hover:text-foreground"
            title="Previous Page"
            aria-label="Previous Page"
          >
            ◀
          </button>
          <span className="font-mono text-[11px] text-muted-foreground whitespace-nowrap">
            {t('workbench.pdfViewer.pageOf', `Page ${currentPage()} of ${totalPages()}`)
              .replace('{current}', String(currentPage()))
              .replace('{total}', String(totalPages()))}
          </span>
          <button
            type="button"
            onClick={handleNextPage}
            disabled={currentPage() >= totalPages()}
            className="p-1 rounded hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed text-muted-foreground hover:text-foreground"
            title="Next Page"
            aria-label="Next Page"
          >
            ▶
          </button>

          <span className="h-4 w-px bg-white/10 mx-1" />

          {/* Zoom Controls */}
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={zoom() <= 0.5}
            className="p-1 rounded hover:bg-white/10 disabled:opacity-30 text-muted-foreground hover:text-foreground"
            title={t('workbench.pdfViewer.zoomOut', 'Zoom Out')}
            aria-label="Zoom Out"
          >
            －
          </button>
          <button
            type="button"
            onClick={handleResetZoom}
            className="font-mono text-[11px] px-1.5 py-0.5 rounded hover:bg-white/10 text-[#f5b51b]"
            title="Reset Zoom"
          >
            {Math.round(zoom() * 100)}%
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            disabled={zoom() >= 2.0}
            className="p-1 rounded hover:bg-white/10 disabled:opacity-30 text-muted-foreground hover:text-foreground"
            title={t('workbench.pdfViewer.zoomIn', 'Zoom In')}
            aria-label="Zoom In"
          >
            ＋
          </button>
          <button
            type="button"
            onClick={handleFitWidth}
            className="px-2 py-0.5 text-[11px] rounded bg-white/5 hover:bg-white/10 text-muted-foreground hover:text-foreground"
            title={t('workbench.pdfViewer.fitWidth', 'Fit to Width')}
          >
            {t('workbench.pdfViewer.fitWidth', 'Fit')}
          </button>
        </div>

        {/* Right: Search, Maximize & Close */}
        <div className="flex items-center gap-2">
          {/* Search Bar */}
          <div className="flex items-center bg-black/40 border border-white/10 rounded px-1.5 py-0.5">
            <input
              type="text"
              value={searchQuery()}
              onInput={(e) => setSearchQuery(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSearch();
                }
              }}
              placeholder={t('workbench.pdfViewer.searchPlaceholder', 'Find...')}
              className="bg-transparent text-[11px] text-[#e2e8f0] placeholder:text-muted-foreground/50 focus:outline-none w-24"
            />
            <button
              type="button"
              onClick={() => void handleSearch()}
              className="text-[10px] text-muted-foreground hover:text-foreground ml-1"
              title="Search"
            >
              🔍
            </button>
          </div>

          <Show when={matchCount() > 0}>
            <div className="flex items-center gap-1 text-[10px] font-mono text-muted-foreground">
              <span>{activeMatchIndex()}/{matchingPages().length}</span>
              <button type="button" onClick={handlePrevMatch} className="hover:text-foreground" title="Previous Match">▲</button>
              <button type="button" onClick={handleNextMatch} className="hover:text-foreground" title="Next Match">▼</button>
            </div>
          </Show>

          <Show when={props.onMaximize}>
            <button
              type="button"
              onClick={props.onMaximize}
              className="p-1 rounded hover:bg-white/10 text-muted-foreground hover:text-foreground"
              title={t('workbench.pdfViewer.maximize', 'Maximize')}
              aria-label="Maximize"
            >
              ⛶
            </button>
          </Show>

          <Show when={props.onClose}>
            <button
              type="button"
              onClick={props.onClose}
              className="p-1 rounded hover:bg-white/10 text-muted-foreground hover:text-foreground"
              title={t('workbench.pdfViewer.close', 'Close')}
              aria-label="Close"
            >
              ✕
            </button>
          </Show>
        </div>
      </header>

      {/* Main Viewport Container */}
      <div
        ref={canvasContainerRef}
        className="zv-pdf-viewport flex-1 overflow-auto flex items-center justify-center p-4 bg-[#050505] relative"
      >
        <Show when={isLoading()}>
          <div className="flex flex-col items-center gap-2 text-muted-foreground animate-pulse text-xs">
            <div className="w-5 h-5 border-2 border-[#f5b51b] border-t-transparent rounded-full animate-spin" />
            <span>Loading PDF document...</span>
          </div>
        </Show>

        <Show when={errorMessage()}>
          <div className="text-rose-400 bg-rose-950/40 border border-rose-500/30 rounded p-4 max-w-md text-xs text-center">
            <p className="font-semibold mb-1">Failed to display PDF</p>
            <p className="font-mono text-[11px] opacity-80">{errorMessage()}</p>
          </div>
        </Show>

        <canvas
          ref={activeCanvasRef}
          className="shadow-2xl border border-white/15 bg-white transition-all duration-150 rounded-sm"
          style={{ display: isLoading() || errorMessage() ? 'none' : 'block' }}
        />
      </div>
    </div>
  );
}
