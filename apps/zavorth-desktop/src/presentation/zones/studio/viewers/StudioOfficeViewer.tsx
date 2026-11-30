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
  parsePptxBinary,
  type ParsedDocxDocument,
  type ParsedPptxDeck,
} from '@/core/studio/ooxmlParser';

export interface StudioOfficeViewerProps {
  readonly fileName: string;
  readonly binaryData?: Uint8Array | undefined;
}

export const StudioOfficeViewer: React.FC<StudioOfficeViewerProps> = ({
  fileName,
  binaryData,
}) => {
  const isPptx = fileName.toLowerCase().endsWith('.pptx');
  const [docx, setDocx] = useState<ParsedDocxDocument | null>(null);
  const [pptx, setPptx] = useState<ParsedPptxDeck | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDocx(null);
    setPptx(null);
    setSlideIdx(0);
    setErrorMessage(null);

    if (!binaryData || binaryData.length === 0) {
      setErrorMessage('No binary document payload loaded. Open a local Office file to preview it natively.');
      return;
    }

    if (isPptx) {
      void parsePptxBinary(binaryData)
        .then((deck) => {
          if (!cancelled) setPptx(deck);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setErrorMessage(err instanceof Error ? err.message : 'Unable to parse PPTX presentation.');
          }
        });
    } else {
      void parseDocxBinary(binaryData)
        .then((doc) => {
          if (!cancelled) setDocx(doc);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setErrorMessage(err instanceof Error ? err.message : 'Unable to parse DOCX document.');
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [fileName, binaryData, isPptx]);

  const activeSlide = pptx?.slides[slideIdx];

  return (
    <div data-testid="studio-office-viewer" className="flex-1 flex flex-col overflow-hidden bg-zv-canvas text-zv-primary">
      <header className="h-9 px-3 bg-zv-sunken/50 border-b border-zv-line flex items-center justify-between gap-2 text-[11px] shrink-0 select-none">
        <div className="flex items-center gap-2 min-w-0">
          {isPptx ? (
            <IconPresentation size={14} className="text-zv-warning shrink-0" />
          ) : (
            <IconFileText size={14} className="text-zv-accent shrink-0" />
          )}
          <span className="truncate font-medium text-zv-primary">{fileName}</span>
        </div>

        {pptx && pptx.slides.length > 0 && (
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
              {slideIdx + 1} / {pptx.slides.length}
            </span>
            <button
              type="button"
              disabled={slideIdx >= pptx.slides.length - 1}
              onClick={() => setSlideIdx((prev) => Math.min(pptx.slides.length - 1, prev + 1))}
              className="p-0.5 rounded hover:bg-zv-hover text-zv-secondary disabled:opacity-30 cursor-pointer"
              aria-label="Next slide"
            >
              <IconChevronRight size={12} />
            </button>
          </div>
        )}
      </header>

      {errorMessage ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-center text-zv-muted">
          <IconAlertCircle size={22} />
          <p className="text-[12.5px] font-medium text-zv-primary">{fileName}</p>
          <p className="text-[11.5px] max-w-sm leading-relaxed">{errorMessage}</p>
        </div>
      ) : isPptx && activeSlide ? (
        <div className="flex-1 overflow-auto p-6 flex flex-col items-center justify-center bg-zv-code">
          <div className="w-full max-w-2xl aspect-[16/9] rounded-2xl bg-zv-canvas border border-zv-line shadow-zv-xl p-8 flex flex-col justify-center gap-4 select-text">
            <div className="text-[10px] font-mono uppercase tracking-wider text-zv-muted">
              Slide {activeSlide.index}
            </div>
            <h2 className="text-[22px] font-semibold text-zv-primary leading-snug">
              {activeSlide.title}
            </h2>
            {activeSlide.lines.length > 0 && (
              <ul className="space-y-2 text-[13.5px] text-zv-secondary leading-relaxed list-disc pl-5">
                {activeSlide.lines.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : docx ? (
        <div className="flex-1 overflow-y-auto p-6 bg-zv-canvas select-text scrollbar-thin">
          <div className="max-w-2xl mx-auto space-y-3">
            {docx.blocks.map((block, idx) => {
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
              return (
                <p key={idx} className="text-[13.5px] leading-relaxed text-zv-secondary">
                  {block.text}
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
