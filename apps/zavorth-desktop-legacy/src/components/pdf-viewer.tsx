import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, FileText, Maximize2, RotateCcw, ZoomIn, ZoomOut } from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export interface PdfViewerProps {
  dataUrl?: string
  url?: string
  fileName?: string
  initialPage?: number
  initialZoom?: number
  onClose?: () => void
  className?: string
}

interface PdfPageProxy {
  readonly pageNumber: number
  getViewport(params: { scale: number }): { width: number; height: number }
  render(params: {
    canvasContext: CanvasRenderingContext2D
    viewport: { width: number; height: number }
  }): { promise: Promise<void> }
}

interface PdfDocumentProxy {
  readonly numPages: number
  getPage(pageNumber: number): Promise<PdfPageProxy>
  destroy?(): Promise<void>
}

interface PdfJsLib {
  getDocument(src: { data?: Uint8Array; url?: string }): {
    promise: Promise<PdfDocumentProxy>
  }
}

function parseBase64DataUrl(dataUrl: string): Uint8Array {
  const base64Index = dataUrl.indexOf('base64,')
  const base64 = base64Index >= 0 ? dataUrl.slice(base64Index + 7) : dataUrl
  const binaryString = atob(base64)
  const len = binaryString.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i)
  }
  return bytes
}

export function PdfViewer({
  dataUrl,
  url,
  fileName = 'document.pdf',
  initialPage = 1,
  initialZoom = 1.0,
  onClose,
  className
}: PdfViewerProps) {
  const [currentPage, setCurrentPage] = useState<number>(initialPage)
  const [totalPages, setTotalPages] = useState<number>(1)
  const [zoom, setZoom] = useState<number>(initialZoom)
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [useIframeFallback, setUseIframeFallback] = useState<boolean>(false)
  const [blobUrl, setBlobUrl] = useState<string | null>(null)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const pdfDocRef = useRef<PdfDocumentProxy | null>(null)

  // Initialize blob URL fallback if needed
  useEffect(() => {
    if (dataUrl) {
      try {
        const bytes = parseBase64DataUrl(dataUrl)
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' })
        const objUrl = URL.createObjectURL(blob)
        setBlobUrl(objUrl)
        return () => URL.revokeObjectURL(objUrl)
      } catch {
        // Handled in loadPdf
      }
    } else if (url) {
      setBlobUrl(url)
    }
  }, [dataUrl, url])

  const renderPage = useCallback(
    async (pageNum: number, scale: number) => {
      if (!pdfDocRef.current || !canvasRef.current) return

      try {
        const page = await pdfDocRef.current.getPage(pageNum)
        const canvas = canvasRef.current
        const context = canvas.getContext('2d')
        if (!context) {
          setUseIframeFallback(true)
          return
        }

        const viewport = page.getViewport({ scale })
        canvas.height = viewport.height
        canvas.width = viewport.width

        await page.render({
          canvasContext: context,
          viewport
        }).promise
      } catch (err) {
        setUseIframeFallback(true)
      }
    },
    []
  )

  useEffect(() => {
    let active = true

    async function loadPdf() {
      setIsLoading(true)
      setError(null)

      try {
        const pdfjs: PdfJsLib = (await import('pdfjs-dist/legacy/build/pdf.mjs')
          .catch(async () => import('pdfjs-dist'))
          .catch(() => null)) as unknown as PdfJsLib

        if (!pdfjs || typeof pdfjs.getDocument !== 'function') {
          // Gracefully degrade to secure iframe blob viewer
          setUseIframeFallback(true)
          setIsLoading(false)
          return
        }

        let src: { data?: Uint8Array; url?: string }
        if (dataUrl) {
          src = { data: parseBase64DataUrl(dataUrl) }
        } else if (url) {
          src = { url }
        } else {
          throw new Error('No PDF source provided')
        }

        const loadingTask = pdfjs.getDocument(src)
        const doc = await loadingTask.promise
        if (!active) return

        pdfDocRef.current = doc
        setTotalPages(doc.numPages)
        setIsLoading(false)
        await renderPage(currentPage, zoom)
      } catch (err) {
        if (!active) return
        setUseIframeFallback(true)
        setIsLoading(false)
      }
    }

    void loadPdf()

    return () => {
      active = false
      if (pdfDocRef.current?.destroy) {
        void pdfDocRef.current.destroy()
      }
    }
  }, [dataUrl, url, renderPage, currentPage, zoom])

  const handlePrevPage = () => {
    if (currentPage > 1) {
      const prev = currentPage - 1
      setCurrentPage(prev)
      void renderPage(prev, zoom)
    }
  }

  const handleNextPage = () => {
    if (currentPage < totalPages) {
      const next = currentPage + 1
      setCurrentPage(next)
      void renderPage(next, zoom)
    }
  }

  const handleZoomIn = () => {
    const nextZoom = Math.min(2.5, +(zoom + 0.2).toFixed(1))
    setZoom(nextZoom)
    void renderPage(currentPage, nextZoom)
  }

  const handleZoomOut = () => {
    const nextZoom = Math.max(0.5, +(zoom - 0.2).toFixed(1))
    setZoom(nextZoom)
    void renderPage(currentPage, nextZoom)
  }

  const handleResetZoom = () => {
    setZoom(1.0)
    void renderPage(currentPage, 1.0)
  }

  return (
    <div
      className={cn(
        'relative flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-zinc-950 text-zinc-200 select-none',
        className
      )}
    >
      {/* Top Controls Toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-white/10 bg-zinc-900/60 px-3 backdrop-blur-md">
        <div className="flex items-center gap-2 truncate">
          <FileText className="size-4 shrink-0 text-emerald-400" />
          <span className="truncate font-mono text-xs text-zinc-300">{fileName}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Paging */}
          <div className="flex items-center gap-1 rounded-md bg-white/5 px-2 py-0.5 border border-white/5">
            <Button
              aria-label="Previous Page"
              className="size-5 rounded p-0 text-zinc-400 hover:text-zinc-100 disabled:opacity-30"
              disabled={currentPage <= 1 || isLoading}
              onClick={handlePrevPage}
              size="icon-xs"
              variant="ghost"
            >
              <ChevronLeft className="size-3.5" />
            </Button>
            <span className="font-mono text-[0.6875rem] text-zinc-300">
              {currentPage} / {totalPages}
            </span>
            <Button
              aria-label="Next Page"
              className="size-5 rounded p-0 text-zinc-400 hover:text-zinc-100 disabled:opacity-30"
              disabled={currentPage >= totalPages || isLoading}
              onClick={handleNextPage}
              size="icon-xs"
              variant="ghost"
            >
              <ChevronRight className="size-3.5" />
            </Button>
          </div>

          {/* Zoom */}
          <div className="flex items-center gap-1 rounded-md bg-white/5 px-1 py-0.5 border border-white/5">
            <Button
              aria-label="Zoom Out"
              className="size-5 rounded p-0 text-zinc-400 hover:text-zinc-100"
              onClick={handleZoomOut}
              size="icon-xs"
              variant="ghost"
            >
              <ZoomOut className="size-3.5" />
            </Button>
            <button
              className="font-mono text-[0.625rem] text-zinc-300 hover:text-white px-1"
              onClick={handleResetZoom}
              title="Reset Zoom"
              type="button"
            >
              {Math.round(zoom * 100)}%
            </button>
            <Button
              aria-label="Zoom In"
              className="size-5 rounded p-0 text-zinc-400 hover:text-zinc-100"
              onClick={handleZoomIn}
              size="icon-xs"
              variant="ghost"
            >
              <ZoomIn className="size-3.5" />
            </Button>
          </div>

          {onClose && (
            <Tip label="Close">
              <Button
                aria-label="Close"
                className="size-6 text-zinc-400 hover:text-zinc-100"
                onClick={onClose}
                size="icon-xs"
                variant="ghost"
              >
                <Codicon name="close" size="0.875rem" />
              </Button>
            </Tip>
          )}
        </div>
      </div>

      {/* Main Canvas / Fallback Viewport */}
      <div className="relative flex flex-1 min-h-0 items-center justify-center overflow-auto p-4 bg-zinc-950/70">
        {isLoading && (
          <div className="flex flex-col items-center gap-2 text-xs text-zinc-400">
            <Codicon className="text-emerald-400" name="loading" size="1.25rem" spinning />
            <span>Rendering document...</span>
          </div>
        )}

        {useIframeFallback && blobUrl ? (
          <iframe
            aria-label={fileName}
            className="h-full w-full border-0 bg-white rounded-lg shadow-xl"
            src={blobUrl}
            title={fileName}
          />
        ) : (
          <canvas
            ref={canvasRef}
            className={cn('rounded-lg shadow-2xl transition-transform duration-150', isLoading && 'hidden')}
          />
        )}
      </div>
    </div>
  )
}
