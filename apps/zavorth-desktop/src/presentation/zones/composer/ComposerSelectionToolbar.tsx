import React, { useEffect, useState } from 'react';
import { IconBold, IconCode, IconItalic, IconLink, IconStrikethrough } from '@tabler/icons-react';

export interface ComposerSelectionToolbarProps {
  readonly textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  readonly value: string;
  readonly onChange: (nextValue: string) => void;
}

type FormatAction = 'bold' | 'italic' | 'code' | 'strike' | 'link';

export const ComposerSelectionToolbar: React.FC<ComposerSelectionToolbarProps> = ({
  textareaRef,
  value,
  onChange,
}) => {
  const [range, setRange] = useState<{ start: number; end: number } | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;

    const syncRange = () => {
      if (document.activeElement !== el) {
        setRange(null);
        return;
      }
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      if (end > start && el.value.slice(start, end).trim().length > 0) {
        setRange({ start, end });
      } else {
        setRange(null);
      }
    };

    const handleBlur = () => {
      setTimeout(() => {
        if (document.activeElement !== el) {
          setRange(null);
        }
      }, 120);
    };

    el.addEventListener('select', syncRange);
    el.addEventListener('mouseup', syncRange);
    el.addEventListener('keyup', syncRange);
    el.addEventListener('blur', handleBlur);
    return () => {
      el.removeEventListener('select', syncRange);
      el.removeEventListener('mouseup', syncRange);
      el.removeEventListener('keyup', syncRange);
      el.removeEventListener('blur', handleBlur);
    };
  }, [textareaRef, value]);

  if (!range) return null;

  const applyFormat = (action: FormatAction) => {
    const el = textareaRef.current;
    if (!el) return;
    const { start, end } = range;
    const selected = value.slice(start, end);
    const before = value.slice(0, start);
    const after = value.slice(end);

    let replacement = selected;
    let cursorOffset = 0;

    if (action === 'bold') {
      replacement = `**${selected}**`;
      cursorOffset = 2;
    } else if (action === 'italic') {
      replacement = `*${selected}*`;
      cursorOffset = 1;
    } else if (action === 'code') {
      replacement = `\`${selected}\``;
      cursorOffset = 1;
    } else if (action === 'strike') {
      replacement = `~~${selected}~~`;
      cursorOffset = 2;
    } else if (action === 'link') {
      replacement = `[${selected}](https://)`;
      cursorOffset = 1;
    }

    const next = `${before}${replacement}${after}`;
    onChange(next);
    setRange(null);

    requestAnimationFrame(() => {
      el.focus();
      const nextStart = start + cursorOffset;
      const nextEnd = nextStart + selected.length;
      el.setSelectionRange(nextStart, nextEnd);
    });
  };

  return (
    <div
      data-testid="composer-selection-toolbar"
      role="toolbar"
      aria-label="Text formatting"
      className="absolute -top-10 left-4 z-40 flex items-center gap-0.5 rounded-lg border border-zv-line bg-zv-surface/95 backdrop-blur-md px-1 py-1 shadow-zv-lg text-zv-primary select-none animate-in fade-in zoom-in-95 duration-100"
    >
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => applyFormat('link')}
        title="Link"
        aria-label="Link"
        className="p-1.5 rounded-md text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <IconLink size={13} />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => applyFormat('bold')}
        title="Bold"
        aria-label="Bold"
        className="p-1.5 rounded-md text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <IconBold size={13} />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => applyFormat('italic')}
        title="Italic"
        aria-label="Italic"
        className="p-1.5 rounded-md text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <IconItalic size={13} />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => applyFormat('code')}
        title="Inline code"
        aria-label="Inline code"
        className="p-1.5 rounded-md text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <IconCode size={13} />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => applyFormat('strike')}
        title="Strikethrough"
        aria-label="Strikethrough"
        className="p-1.5 rounded-md text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <IconStrikethrough size={13} />
      </button>
    </div>
  );
};
