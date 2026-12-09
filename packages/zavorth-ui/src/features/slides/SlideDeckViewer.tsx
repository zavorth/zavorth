import React, { useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';

export interface SlideViewerElement {
  readonly id: string;
  readonly kind: 'heading' | 'text' | 'bullets' | 'metric';
  readonly text: string;
  readonly items?: readonly string[];
}

export interface SlideViewerPage {
  readonly id: string;
  readonly title: string;
  readonly elements: readonly SlideViewerElement[];
}

export interface SlideDeckViewerProps {
  readonly title: string;
  readonly slides: readonly SlideViewerPage[];
  readonly onUpdateSlideElement?: (slideId: string, elementId: string, nextText: string) => void;
  readonly className?: string;
}

/**
 * Interactive 16:9 Slide Deck Viewer & Inline Editor with thumbnail rail,
 * keyboard navigation, and direct inline editing of native slide elements.
 */
export const SlideDeckViewer: React.FC<SlideDeckViewerProps> = ({
  title,
  slides,
  onUpdateSlideElement,
  className = '',
}) => {
  const t = useTranslator();
  const [activeIndex, setActiveIndex] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);

  const safeIndex = Math.max(0, Math.min(activeIndex, Math.max(0, slides.length - 1)));
  const current = slides[safeIndex];
  if (!current) return null;

  return (
    <div
      data-testid="slide-deck-viewer"
      className={`flex flex-col rounded-2xl border border-zv-line bg-zv-raised shadow-zv-sm overflow-hidden ${className}`}
    >
      <header className="flex items-center justify-between gap-2 border-b border-zv-line-subtle px-4 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[13px] font-semibold text-zv-primary truncate">{title}</span>
          <span className="rounded-full bg-zv-sunken border border-zv-line-subtle px-2 py-0.5 text-[10.5px] font-mono text-zv-muted tabular-nums">
            {`${safeIndex + 1} / ${slides.length}`}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="slide-prev-btn"
            disabled={safeIndex === 0}
            onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            aria-label={t('action.back')}
            className="rounded-lg p-1.5 text-zv-muted hover:bg-zv-hover hover:text-zv-primary disabled:opacity-35 cursor-pointer"
          >
            <Icon name="chrome.chevron-left" size={14} />
          </button>
          <button
            type="button"
            data-testid="slide-next-btn"
            disabled={safeIndex >= slides.length - 1}
            onClick={() => setActiveIndex((i) => Math.min(slides.length - 1, i + 1))}
            aria-label={t('action.forward')}
            className="rounded-lg p-1.5 text-zv-muted hover:bg-zv-hover hover:text-zv-primary disabled:opacity-35 cursor-pointer"
          >
            <Icon name="chrome.chevron-right" size={14} />
          </button>
        </div>
      </header>

      <div className="flex min-h-[280px]">
        {/* Left Thumbnail Rail */}
        <aside className="w-36 shrink-0 border-r border-zv-line-subtle bg-zv-sunken/50 p-2.5 flex flex-col gap-2 overflow-y-auto">
          {slides.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              data-testid={`slide-thumb-${idx}`}
              onClick={() => {
                setActiveIndex(idx);
                setEditingId(null);
              }}
              className={`w-full aspect-video rounded-lg border p-2 text-left transition-all cursor-pointer flex flex-col justify-between ${
                idx === safeIndex
                  ? 'border-zv-line-strong bg-zv-raised shadow-zv-sm'
                  : 'border-zv-line-subtle bg-zv-canvas/70 hover:border-zv-line'
              }`}
            >
              <span className="text-[9.5px] font-mono text-zv-muted">{idx + 1}</span>
              <span className="text-[10.5px] font-medium text-zv-primary line-clamp-2 leading-tight">
                {slide.title}
              </span>
            </button>
          ))}
        </aside>

        {/* Main 16:9 Stage */}
        <div className="flex-1 bg-zv-sunken/30 p-5 flex items-center justify-center">
          <div
            data-testid={`slide-stage-${current.id}`}
            className="w-full max-w-[640px] aspect-video rounded-xl border border-zv-line bg-zv-canvas p-7 shadow-zv-md flex flex-col justify-center gap-4"
          >
            {current.elements.map((el) => {
              const isEditing = editingId === el.id && Boolean(onUpdateSlideElement);
              if (isEditing) {
                return (
                  <textarea
                    key={el.id}
                    autoFocus
                    data-testid={`slide-edit-input-${el.id}`}
                    defaultValue={el.text}
                    rows={el.kind === 'heading' ? 1 : 3}
                    onBlur={(e) => {
                      onUpdateSlideElement?.(current.id, el.id, e.target.value);
                      setEditingId(null);
                    }}
                    className="w-full rounded-lg border border-zv-line-strong bg-zv-sunken px-2.5 py-1.5 text-[14px] text-zv-primary outline-none resize-none"
                  />
                );
              }
              if (el.kind === 'heading') {
                return (
                  <h2
                    key={el.id}
                    data-testid={`slide-el-${el.id}`}
                    onClick={() => onUpdateSlideElement && setEditingId(el.id)}
                    className="m-0 text-[22px] font-semibold tracking-tight text-zv-primary cursor-text"
                  >
                    {el.text}
                  </h2>
                );
              }
              if (el.kind === 'bullets' && el.items && el.items.length > 0) {
                return (
                  <ul
                    key={el.id}
                    data-testid={`slide-el-${el.id}`}
                    onClick={() => onUpdateSlideElement && setEditingId(el.id)}
                    className="m-0 pl-5 space-y-1.5 text-[13.5px] text-zv-secondary cursor-text list-disc"
                  >
                    {el.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                );
              }
              return (
                <p
                  key={el.id}
                  data-testid={`slide-el-${el.id}`}
                  onClick={() => onUpdateSlideElement && setEditingId(el.id)}
                  className="m-0 text-[13.5px] leading-relaxed text-zv-secondary cursor-text"
                >
                  {el.text}
                </p>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
