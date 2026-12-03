/**
 * Add Source Modal Dialog
 *
 * Ingests text/markdown, local files (real byte upload to CAS), or web URLs
 * into the active Codex workspace via Gateway MNEMOS ingestion.
 */

import React, { useRef, useState } from 'react';
import { IconAlertTriangle, IconUpload } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { Codicon } from '@/components/ui/codicon';
import { addSourceToCodex } from '@/store/codex';
import { cn } from '@/lib/utils';

export interface AddSourceDialogProps {
  readonly codexId: string;
  readonly open: boolean;
  readonly onClose: () => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Failed to read selected file'));
    };
    reader.readAsDataURL(file);
  });
}

export function AddSourceDialog({ codexId, open, onClose }: AddSourceDialogProps) {
  const t = useTranslator();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sourceType, setSourceType] = useState<'text' | 'file' | 'url'>('text');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [selectedFile, setSelectedFile] = useState<{
    readonly name: string;
    readonly mimeType: string;
    readonly base64: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!open) return null;

  const resetAndClose = () => {
    setTitle('');
    setContent('');
    setSelectedFile(null);
    setErrorMessage(null);
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    try {
      const base64 = await readFileAsBase64(file);
      setSelectedFile({
        name: file.name,
        mimeType: file.type || 'text/plain',
        base64,
      });
      if (!title.trim()) {
        setTitle(file.name);
      }
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const canSubmit =
    !isSubmitting &&
    (sourceType === 'file'
      ? selectedFile !== null
      : sourceType === 'url'
        ? content.trim().length > 0
        : title.trim().length > 0 && content.trim().length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      if (sourceType === 'url') {
        const trimmedUrl = content.trim();
        await addSourceToCodex(codexId, {
          title: title.trim() || trimmedUrl,
          url: trimmedUrl,
          mimeType: 'text/html',
        });
      } else if (sourceType === 'file' && selectedFile) {
        await addSourceToCodex(codexId, {
          title: title.trim() || selectedFile.name,
          originalFilename: selectedFile.name,
          mimeType: selectedFile.mimeType,
          contentBase64: selectedFile.base64,
        });
      } else {
        await addSourceToCodex(codexId, {
          title: title.trim(),
          content: content.trim(),
          mimeType: 'text/markdown',
        });
      }
      resetAndClose();
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex w-full max-w-lg flex-col rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) shadow-2xl">
        <div className="flex items-center justify-between border-b border-(--ui-stroke-tertiary) px-5 py-3.5">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <Codicon name="add" className="size-4 text-foreground" />
              <h3 className="text-sm font-semibold text-foreground">{t('codex.addSource.title')}</h3>
            </div>
            <p className="text-[11px] text-(--ui-text-tertiary)">{t('codex.addSource.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label={t('action.close')}
            className="rounded-md p-1 text-(--ui-text-tertiary) hover:bg-(--ui-control-hover-background) hover:text-foreground"
          >
            <Codicon name="close" className="size-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4 p-5">
          <div className="flex rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-background) p-0.5">
            <button
              type="button"
              onClick={() => {
                setSourceType('text');
                setErrorMessage(null);
              }}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors',
                sourceType === 'text'
                  ? 'bg-foreground text-background shadow-xs'
                  : 'text-(--ui-text-tertiary) hover:text-foreground',
              )}
            >
              <Codicon name="edit" className="size-3.5" />
              <span>{t('codex.addSource.tabText')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSourceType('file');
                setErrorMessage(null);
              }}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors',
                sourceType === 'file'
                  ? 'bg-foreground text-background shadow-xs'
                  : 'text-(--ui-text-tertiary) hover:text-foreground',
              )}
            >
              <Codicon name="file" className="size-3.5" />
              <span>{t('common.files')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSourceType('url');
                setErrorMessage(null);
              }}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors',
                sourceType === 'url'
                  ? 'bg-foreground text-background shadow-xs'
                  : 'text-(--ui-text-tertiary) hover:text-foreground',
              )}
            >
              <Codicon name="link" className="size-3.5" />
              <span>{t('codex.addSource.tabUrl')}</span>
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-(--ui-text-secondary)">
              {t('codex.addSource.labelTitle')}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                sourceType === 'url'
                  ? t('codex.addSource.placeholderUrl')
                  : t('codex.addSource.placeholderDoc')
              }
              className="w-full rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-background) px-3 py-2 text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:border-foreground focus:outline-hidden"
              required={sourceType === 'text'}
            />
          </div>

          {sourceType === 'file' ? (
            <div className="flex flex-col gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.markdown,.ts,.tsx,.js,.jsx,.json,.yaml,.yml,.csv,.html,.pdf,.mp3,.wav,.m4a,.ogg"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-(--ui-stroke-secondary) bg-(--ui-background)/60 px-4 py-7 text-xs text-(--ui-text-secondary) transition-colors hover:border-foreground hover:text-foreground"
              >
                <IconUpload className="size-5" stroke={1.8} />
                <span className="font-medium">
                  {selectedFile ? selectedFile.name : t('action.openFile')}
                </span>
                {selectedFile && (
                  <span className="font-mono text-[10px] text-(--ui-text-tertiary)">
                    {selectedFile.mimeType}
                  </span>
                )}
              </button>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-medium text-(--ui-text-secondary)">
                {sourceType === 'url'
                  ? t('codex.addSource.labelUrl')
                  : t('codex.addSource.labelContent')}
              </label>
              {sourceType === 'url' ? (
                <input
                  type="url"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-background) px-3 py-2 text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:border-foreground focus:outline-hidden"
                  required
                />
              ) : (
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  rows={6}
                  placeholder={t('codex.addSource.placeholderContent')}
                  className="w-full resize-none rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-background) px-3 py-2 font-mono text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:border-foreground focus:outline-hidden"
                  required
                />
              )}
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <IconAlertTriangle className="mt-0.5 size-3.5 shrink-0" stroke={2} />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-(--ui-stroke-tertiary) pt-2">
            <button
              type="button"
              onClick={resetAndClose}
              className="rounded-md px-3 py-1.5 text-xs font-medium text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background)"
            >
              {t('action.cancel')}
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex items-center gap-1.5 rounded-md bg-foreground px-4 py-1.5 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Codicon name="check" className="size-3.5" />
              <span>
                {isSubmitting ? t('codex.addSource.submitLoading') : t('codex.addSource.submit')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
