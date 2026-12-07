import React, { useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { RichMessageBody } from '@zavorth/ui/features/chat';
import {
  IconCopy,
  IconCheck,
  IconColumns,
  IconEye,
  IconEdit,
  IconTable,
  IconListCheck,
  IconQuote,
} from '@tabler/icons-react';
import {
  openMediaLightbox,
  openUrlInEmbeddedBrowser,
} from '@/core/workspace/surfaceNavigationStore';

export interface StudioMarkdownViewerProps {
  readonly content: string;
  readonly onChange?: ((newContent: string) => void) | undefined;
}

/**
 * Studio Markdown editor and real GFM preview powered by `@zavorth/ui`'s RichMessageBody.
 */
export const StudioMarkdownViewer: React.FC<StudioMarkdownViewerProps> = ({
  content,
  onChange,
}) => {
  const t = useTranslator();
  const [layoutMode, setLayoutMode] = useState<'split' | 'preview' | 'edit'>('preview');
  const [copiedAll, setCopiedAll] = useState(false);

  const handleCopyDocument = () => {
    void navigator.clipboard.writeText(content);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 1800);
  };

  const handleInsertText = (snippet: string) => {
    if (onChange) {
      onChange(content ? `${content}\n${snippet}` : snippet);
    }
  };

  return (
    <div data-testid="studio-markdown-viewer" className="flex-1 flex flex-col overflow-hidden bg-zv-canvas">
      <header className="h-9 px-3 bg-zv-sunken/40 border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted shrink-0 select-none gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleInsertText('## Section Title\n')}
            className="px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary font-semibold transition-colors cursor-pointer"
          >
            H2
          </button>
          <button
            type="button"
            onClick={() =>
              handleInsertText('| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |\n')
            }
            className="px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary flex items-center gap-1 transition-colors cursor-pointer"
          >
            <IconTable size={12} />
            <span>{t('studio.doc.tableInsert')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleInsertText('- [ ] Pending item\n- [x] Completed item\n')}
            className="px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary flex items-center gap-1 transition-colors cursor-pointer"
          >
            <IconListCheck size={12} />
            <span>{t('composer.status.todos')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleInsertText('> Highlighted note\n')}
            className="px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary flex items-center gap-1 transition-colors cursor-pointer"
          >
            <IconQuote size={12} />
            <span>{t('studio.doc.quote')}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyDocument}
            className="px-2 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary flex items-center gap-1 transition-colors cursor-pointer"
          >
            {copiedAll ? <IconCheck size={12} className="text-zv-success" /> : <IconCopy size={12} />}
            <span>{copiedAll ? t('action.copied') : t('action.copy')}</span>
          </button>

          <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded-md border border-zv-line">
            <button
              type="button"
              onClick={() => setLayoutMode('edit')}
              className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors cursor-pointer ${
                layoutMode === 'edit' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconEdit size={11} />
              <span>{t('files.modeEdit')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('split')}
              className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors cursor-pointer ${
                layoutMode === 'split' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconColumns size={11} />
              <span>{t('studio.doc.splitLayout')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('preview')}
              className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors cursor-pointer ${
                layoutMode === 'preview' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconEye size={11} />
              <span>{t('composer.permission.read')}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 overflow-hidden divide-x divide-zv-line">
        {(layoutMode === 'edit' || layoutMode === 'split') && (
          <div className="flex-1 flex flex-col p-4 overflow-auto bg-zv-code">
            <textarea
              value={content}
              onChange={(e) => onChange?.(e.target.value)}
              className="flex-1 w-full bg-transparent text-zv-primary resize-none outline-none font-mono text-[12.5px] leading-relaxed scrollbar-thin scrollbar-thumb-zv-scrollbar"
              spellCheck={false}
              placeholder="Write Markdown content..."
            />
          </div>
        )}

        {(layoutMode === 'preview' || layoutMode === 'split') && (
          <div className="flex-1 p-6 overflow-y-auto bg-zv-canvas font-sans text-zv-primary select-text scrollbar-thin">
            <div className="max-w-2xl mx-auto">
              <RichMessageBody
                content={content}
                onOpenUrl={(url) => openUrlInEmbeddedBrowser(url)}
                onOpenLightbox={(item) => openMediaLightbox(item)}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
