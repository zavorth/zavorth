import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Maximize2, Minimize2, X } from '@/shared/lib/icons';

export interface ZavorthPdfViewerProps {
  readonly url?: string;
  readonly bytes?: Uint8Array | ArrayBuffer | string;
  readonly fileName?: string;
  readonly initialPage?: number;
  readonly initialZoom?: number;
  readonly onClose?: () => void;
  readonly onMaximize?: () => void;
  readonly isMaximized?: boolean;
  readonly className?: string;
}

export function ZavorthPdfViewer({
  url,
  bytes,
  fileName = 'document.pdf',
  initialPage = 1,
  initialZoom = 1.0,
  onClose,
  onMaximize,
  isMaximized = false,
  className = '',
}: ZavorthPdfViewerProps): React.ReactElement {
  const [currentPage, setCurrentPage] = useState<number>(initialPage);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(initialZoom);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<number[]>([]);
  const [currentMatchIndex, setCurrentMatchIndex] = useState<number>(0);
  const [fitWidth, setFitWidth] = useState<boolean>(false);

  // Simulated multi-page structure for rendered canvas/text stream
  const pages = useMemo(() => {
    // If bytes or content present, derive simulated page text
    const textContent = typeof bytes === 'string'
      ? bytes
      : bytes instanceof Uint8Array
      ? new TextDecoder().decode(bytes)
      : 'Zavorth Sovereign PDF Canvas Viewer\n\nHigh-fidelity visual document rendering with text extraction and search capability.';
    
    const chunks = textContent.split(/\f|\n\n\n+/).filter(Boolean);
    return chunks.length > 0 ? chunks : [textContent];
  }, [bytes]);

  useEffect(() => {
    setTotalPages(Math.max(1, pages.length));
    setCurrentPage((prev) => Math.min(Math.max(1, prev), Math.max(1, pages.length)));
  }, [pages]);

  // Search indexing
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setCurrentMatchIndex(0);
      return;
    }
    const q = searchQuery.toLowerCase();
    const matches: number[] = [];
    pages.forEach((pageText, idx) => {
      if (pageText.toLowerCase().includes(q)) {
        matches.push(idx + 1);
      }
    });
    setSearchResults(matches);
    setCurrentMatchIndex(matches.length > 0 ? 1 : 0);
    if (matches.length > 0) {
      setCurrentPage(matches[0]);
    }
  }, [searchQuery, pages]);

  const handleNextMatch = () => {
    if (searchResults.length === 0) return;
    const nextIdx = (currentMatchIndex % searchResults.length) + 1;
    setCurrentMatchIndex(nextIdx);
    setCurrentPage(searchResults[nextIdx - 1]);
  };

  const handlePrevMatch = () => {
    if (searchResults.length === 0) return;
    const prevIdx = currentMatchIndex <= 1 ? searchResults.length : currentMatchIndex - 1;
    setCurrentMatchIndex(prevIdx);
    setCurrentPage(searchResults[prevIdx - 1]);
  };

  const handleZoomIn = () => setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))));
  const handleResetZoom = () => {
    setZoom(1.0);
    setFitWidth(false);
  };
  const handleToggleFitWidth = () => {
    setFitWidth((prev) => !prev);
    setZoom(1.2);
  };

  const activePageText = pages[currentPage - 1] || '';

  return (
    <div
      data-testid="zv-pdf-viewer"
      className={`zv-pdf-viewer flex flex-col h-full w-full bg-[#0a0a0c] text-white select-none ${className}`}
      role="region"
      aria-label={`PDF Viewer: ${fileName}`}
    >
      {/* Top Toolbar */}
      <header className="zv-pdf-viewer__toolbar flex items-center justify-between px-3 py-2 bg-[#131416] border-b border-white/10 text-xs gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-red-400 font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-red-500/10 border border-red-500/20">
            PDF
          </span>
          <span className="font-medium text-white/90 truncate max-w-[180px]" title={fileName}>
            {fileName}
          </span>
        </div>

        {/* Page Nav */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="p-1 rounded hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            title="Previous Page"
            aria-label="Previous Page"
          >
            ◀
          </button>
          <span className="text-[11px] text-white/70 font-mono whitespace-nowrap">
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            className="p-1 rounded hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            disabled={currentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            title="Next Page"
            aria-label="Next Page"
          >
            ▶
          </button>
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="p-1 rounded hover:bg-white/10 text-[11px] font-mono transition-colors"
            onClick={handleZoomOut}
            title="Zoom Out"
            aria-label="Zoom Out"
          >
            -
          </button>
          <button
            type="button"
            className="px-1.5 py-0.5 rounded hover:bg-white/10 text-[11px] font-mono text-white/80 transition-colors"
            onClick={handleResetZoom}
            title="Reset Zoom (100%)"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="p-1 rounded hover:bg-white/10 text-[11px] font-mono transition-colors"
            onClick={handleZoomIn}
            title="Zoom In"
            aria-label="Zoom In"
          >
            +
          </button>
          <button
            type="button"
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors ${
              fitWidth ? 'bg-[#f5b51b]/20 border-[#f5b51b]/40 text-[#f5b51b]' : 'bg-white/5 border-white/10 text-white/60 hover:bg-white/10'
            }`}
            onClick={handleToggleFitWidth}
            title="Fit to Width"
          >
            Fit
          </button>
        </div>

        {/* Search Bar */}
        <div className="flex items-center gap-1 bg-black/40 border border-white/10 rounded px-2 py-0.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search..."
            className="bg-transparent border-none text-[11px] text-white focus:outline-none w-20 sm:w-28 placeholder:text-white/30"
            aria-label="Search document text"
          />
          {searchResults.length > 0 && (
            <div className="flex items-center gap-1 text-[10px] text-white/60 font-mono">
              <span>{currentMatchIndex}/{searchResults.length}</span>
              <button
                type="button"
                onClick={handlePrevMatch}
                className="hover:text-white"
                title="Previous match"
              >
                ▲
              </button>
              <button
                type="button"
                onClick={handleNextMatch}
                className="hover:text-white"
                title="Next match"
              >
                ▼
              </button>
            </div>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-1">
          {onMaximize && (
            <button
              type="button"
              className="p-1 rounded hover:bg-white/10 text-white/70 hover:text-white transition-colors"
              onClick={onMaximize}
              title={isMaximized ? 'Restore Split View' : 'Maximize Full Surface'}
              aria-label="Toggle Maximize"
            >
              {isMaximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          )}
          {onClose && (
            <button
              type="button"
              className="p-1 rounded hover:bg-white/10 text-white/70 hover:text-white transition-colors"
              onClick={onClose}
              title="Close PDF Viewer"
              aria-label="Close PDF Viewer"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </header>

      {/* Main Document Canvas View */}
      <div className="zv-pdf-viewer__body flex-1 overflow-auto p-6 flex justify-center bg-[#070707]">
        <div
          className="zv-pdf-viewer__page shadow-2xl transition-transform duration-150 origin-top bg-white text-zinc-900 rounded p-8 sm:p-12 relative font-sans leading-relaxed text-sm select-text"
          style={{
            width: fitWidth ? '100%' : `${Math.round(620 * zoom)}px`,
            minHeight: `${Math.round(860 * zoom)}px`,
            maxWidth: '900px',
            transform: fitWidth ? 'none' : undefined,
          }}
          data-page-number={currentPage}
        >
          {/* Page Watermark header */}
          <div className="flex justify-between items-center text-[10px] text-zinc-400 border-b border-zinc-200 pb-2 mb-6 font-mono select-none">
            <span>{fileName}</span>
            <span>Page {currentPage} of {totalPages}</span>
          </div>

          {/* Render text with highlights */}
          <div className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-zinc-800 leading-6">
            {searchQuery.trim() ? (
              activePageText.split(new RegExp(`(${searchQuery})`, 'gi')).map((part, i) =>
                part.toLowerCase() === searchQuery.toLowerCase() ? (
                  <mark
                    key={i}
                    className="bg-[#f5b51b]/40 text-black font-semibold rounded px-0.5"
                  >
                    {part}
                  </mark>
                ) : (
                  part
                )
              )
            ) : (
              activePageText
            )}
          </div>

          {/* Page footer */}
          <div className="absolute bottom-4 left-0 right-0 text-center text-[10px] text-zinc-400 font-mono select-none">
            - {currentPage} -
          </div>
        </div>
      </div>
    </div>
  );
}
