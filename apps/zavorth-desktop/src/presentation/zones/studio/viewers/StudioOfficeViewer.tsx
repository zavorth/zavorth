import React, { useEffect, useState } from 'react';
import {
  IconFileText,
  IconPresentation,
  IconChevronLeft,
  IconChevronRight,
  IconAlertCircle,
} from '@tabler/icons-react';
import {
  parseDocxBinary,
  parseOdpBinary,
  parseOdtBinary,
  parsePptxBinary,
  parseRtfText,
  type ParsedDocxDocument,
  type ParsedPptxDeck,
} from '@/core/studio/ooxmlParser';
import { useTranslator } from '@zavorth/ui';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { StudioPdfViewer } from './StudioPdfViewer';

export interface StudioOfficeViewerProps {
  readonly fileName: string;
  readonly filePath?: string | undefined;
  readonly content?: string | undefined;
  readonly binaryData?: Uint8Array | undefined;
}

export const StudioOfficeViewer: React.FC<StudioOfficeViewerProps> = ({
  fileName,
  filePath,
  content = '',
  binaryData,
}) => {
  const t = useTranslator();
  const lower = fileName.toLowerCase();
  const isSlideDeck = lower.endsWith('.pptx') || lower.endsWith('.odp');
  const isOdp = lower.endsWith('.odp');
  const isOdt = lower.endsWith('.odt');
  const isRtf = lower.endsWith('.rtf');

  const [doc, setDoc] = useState<ParsedDocxDocument | null>(null);
  const [deck, setDeck] = useState<ParsedPptxDeck | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [convertedPdfDataUrl, setConvertedPdfDataUrl] = useState<string | null>(null);
  const [renderMode, setRenderMode] = useState<'native' | 'pdf'>('native');

  // Layer 1: Instant zero-dependency local parser (works for all users without Office installed)
  useEffect(() => {
    let cancelled = false;
    setDoc(null);
    setDeck(null);
    setSlideIdx(0);
    setErrorMessage(null);

    if (isRtf) {
      const rtfSource =
        content.trim() ||
        (binaryData ? new TextDecoder('utf-8', { fatal: false }).decode(binaryData) : '');
      if (!rtfSource.trim()) {
        setErrorMessage('Empty RTF document.');
        return;
      }
      setDoc(parseRtfText(rtfSource));
      return;
    }

    if (!binaryData || binaryData.length === 0) {
      setErrorMessage('No binary document payload loaded. Open a local document file to preview it natively.');
      return;
    }

    if (isSlideDeck) {
      const parser = isOdp ? parseOdpBinary(binaryData) : parsePptxBinary(binaryData);
      void parser
        .then((parsed) => {
          if (!cancelled) setDeck(parsed);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setErrorMessage(err instanceof Error ? err.message : 'Unable to parse slide presentation.');
          }
        });
    } else {
      const parser = isOdt ? parseOdtBinary(binaryData) : parseDocxBinary(binaryData);
      void parser
        .then((parsed) => {
          if (!cancelled) setDoc(parsed);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setErrorMessage(err instanceof Error ? err.message : 'Unable to parse document.');
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [fileName, content, binaryData, isSlideDeck, isOdp, isOdt, isRtf]);

  // Layer 2: Silent background headless PDF conversion when LibreOffice is installed on host
  useEffect(() => {
    let cancelled = false;
    setConvertedPdfDataUrl(null);
    setRenderMode('native');

    if (!desktopBridge.isElectron || !filePath?.trim()) {
      return;
    }

    void desktopBridge
      .convertOfficeToPdf(filePath)
      .then((res) => {
        if (!cancelled && res.ok && res.pdfBase64) {
          setConvertedPdfDataUrl(`data:application/pdf;base64,${res.pdfBase64}`);
        }
      })
      .catch(() => {
        // Stay cleanly on Layer 1 native viewer.
      });

    return () => {
      cancelled = true;
    };
  }, [filePath]);

  const activeSlide = deck?.slides[slideIdx];

  return (
    <div data-testid="studio-office-viewer" className="flex-1 flex flex-col overflow-hidden bg-zv-canvas text-zv-primary">
      <header className="h-9 px-3 bg-zv-sunken/50 border-b border-zv-line flex items-center justify-between gap-2 text-[11px] shrink-0 select-none">
        <div className="flex items-center gap-2 min-w-0">
          {isSlideDeck ? (
            <IconPresentation size={14} className="text-zv-warning shrink-0" />
          ) : (
            <IconFileText size={14} className="text-zv-accent shrink-0" />
          )}
          <span className="truncate font-medium text-zv-primary">{fileName}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {convertedPdfDataUrl && (
            <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded-md border border-zv-line text-[10.5px]">
              <button
                type="button"
                onClick={() => setRenderMode('native')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                  renderMode === 'native' ? 'bg-zv-raised text-zv-primary font-medium' : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                Native
              </button>
              <button
                type="button"
                onClick={() => setRenderMode('pdf')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                  renderMode === 'pdf' ? 'bg-zv-raised text-zv-primary font-medium' : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('onboarding.steps.provider.capPdf')}
              </button>
            </div>
          )}

          {renderMode === 'native' && deck && deck.slides.length > 0 && (
            <div className="flex items-center gap-1 bg-zv-raised px-1.5 py-0.5 rounded-md border border-zv-line font-mono text-[10.5px]">
              <button
                type="button"
                disabled={slideIdx <= 0}
                onClick={() => setSlideIdx((prev) => Math.max(0, prev - 1))}
                className="p-0.5 rounded hover:bg-zv-hover text-zv-secondary disabled:opacity-30 cursor-pointer"
                aria-label="Previous slide"
              >
                <IconChevronLeft size={12} />
              </button>
              <span className="px-1 text-zv-primary">
                {`${slideIdx + 1} / ${deck.slides.length}`}
              </span>
              <button
                type="button"
                disabled={slideIdx >= deck.slides.length - 1}
                onClick={() => setSlideIdx((prev) => Math.min(deck.slides.length - 1, prev + 1))}
                className="p-0.5 rounded hover:bg-zv-hover text-zv-secondary disabled:opacity-30 cursor-pointer"
                aria-label="Next slide"
              >
                <IconChevronRight size={12} />
              </button>
            </div>
          )}
        </div>
      </header>

      {renderMode === 'pdf' && convertedPdfDataUrl ? (
        <StudioPdfViewer fileName={fileName} content={convertedPdfDataUrl} />
      ) : errorMessage ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-center text-zv-muted">
          <IconAlertCircle size={22} />
          <p className="text-[12.5px] font-medium text-zv-primary">{fileName}</p>
          <p className="text-[11.5px] max-w-sm leading-relaxed">{errorMessage}</p>
        </div>
      ) : isSlideDeck && activeSlide ? (
        <div className="flex-1 overflow-auto p-6 flex flex-col items-center justify-center bg-zv-code">
          <div className="w-full max-w-2xl min-h-[340px] rounded-2xl bg-zv-canvas border border-zv-line shadow-zv-xl p-7 flex flex-col justify-center gap-4 select-text">
            <div className="text-[10px] font-mono uppercase tracking-wider text-zv-muted">
              {`Slide ${activeSlide.index}`}
            </div>
            <h2 className="text-[21px] font-semibold text-zv-primary leading-snug">
              {activeSlide.title}
            </h2>
            <div className={`grid gap-5 items-center ${activeSlide.images?.length ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
              {activeSlide.lines.length > 0 && (
                <ul className="space-y-2 text-[13.5px] text-zv-secondary leading-relaxed list-disc pl-5">
                  {activeSlide.lines.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              )}
              {activeSlide.images && activeSlide.images.length > 0 && (
                <div className="flex flex-col gap-2">
                  {activeSlide.images.map((img, i) => (
                    <img
                      key={i}
                      src={img.dataUrl}
                      alt={img.alt || `Slide ${activeSlide.index} media`}
                      className="w-full max-h-56 object-contain rounded-xl border border-zv-line bg-zv-sunken/40 p-1"
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : doc ? (
        <div className="flex-1 overflow-y-auto p-6 bg-zv-canvas select-text scrollbar-thin">
          <div className="max-w-2xl mx-auto space-y-3">
            {doc.blocks.map((block, idx) => {
              if (block.kind === 'heading') {
                const sizeClass =
                  block.level === 1
                    ? 'text-[20px] font-semibold border-b border-zv-line pb-2 mt-4'
                    : block.level === 2
                      ? 'text-[16px] font-semibold mt-3'
                      : 'text-[14px] font-medium mt-2';
                return (
                  <div key={idx} className={`text-zv-primary ${sizeClass}`}>
                    {block.text}
                  </div>
                );
              }
              if (block.kind === 'image') {
                return (
                  <figure key={idx} className="my-3">
                    <img
                      src={block.media.dataUrl}
                      alt={block.media.alt || fileName}
                      className="max-w-full max-h-72 rounded-xl border border-zv-line object-contain bg-zv-sunken/40 p-1"
                    />
                  </figure>
                );
              }
              if (block.kind === 'table') {
                return (
                  <div key={idx} className="overflow-x-auto rounded-lg border border-zv-line my-3">
                    <table className="w-full border-collapse text-[12px]">
                      <tbody className="divide-y divide-zv-line/60">
                        {block.rows.map((row, rIdx) => (
                          <tr key={rIdx} className={rIdx === 0 ? 'bg-zv-sunken font-medium text-zv-primary' : 'text-zv-secondary'}>
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="px-3 py-1.5 border-r border-zv-line/50 last:border-r-0">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              }

              const contentNodes = block.runs
                ? block.runs.map((run, rIdx) => {
                    let node: React.ReactNode = run.text;
                    if (run.bold) node = <strong key={`b-${rIdx}`} className="font-semibold text-zv-primary">{node}</strong>;
                    if (run.italic) node = <em key={`i-${rIdx}`}>{node}</em>;
                    if (run.underline) node = <u key={`u-${rIdx}`}>{node}</u>;
                    return <React.Fragment key={rIdx}>{node}</React.Fragment>;
                  })
                : block.text;

              if (block.isListItem) {
                return (
                  <div key={idx} className="flex items-start gap-2 pl-2 text-[13.5px] leading-relaxed text-zv-secondary">
                    <span className="mt-2 size-1.5 rounded-full bg-zv-muted shrink-0" aria-hidden="true" />
                    <span>{contentNodes}</span>
                  </div>
                );
              }

              return (
                <p key={idx} className="text-[13.5px] leading-relaxed text-zv-secondary">
                  {contentNodes}
                </p>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-[12px] text-zv-muted">
          Loading document...
        </div>
      )}
    </div>
  );
};
