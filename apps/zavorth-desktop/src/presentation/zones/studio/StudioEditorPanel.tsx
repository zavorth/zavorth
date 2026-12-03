import React, { useCallback, useEffect, useState } from 'react';
import { Button, useTranslator } from '@zavorth/ui';
import {
  createStudioEditorDraft,
  isStudioEditorDraftDirty,
  reconcileStudioEditorDraft,
  revertStudioEditorDraft,
  updateStudioEditorDraft,
} from '@/core/studio/StudioEditorDraft';
import type { StudioDocument } from '@/core/studio/StudioDocumentContracts';
import { saveStudioDocument } from '@/store/studioDocument';
import { cn } from '@/lib/utils';

export interface StudioEditorPanelProps {
  readonly document: StudioDocument;
  readonly disabled?: boolean;
}

/**
 * The raw document editor.
 *
 * The textarea is the document until Save. The dirty marker is a comparison
 * against the last confirmed bytes, and a successful save adopts exactly what
 * the backend returned.
 */
export const StudioEditorPanel: React.FC<StudioEditorPanelProps> = ({
  document,
  disabled = false,
}) => {
  const t = useTranslator();
  const [draft, setDraft] = useState(() => createStudioEditorDraft(document));
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setDraft((current) => reconcileStudioEditorDraft(current, document));
  }, [document]);

  const dirty = isStudioEditorDraftDirty(draft);
  const busy = disabled || isSaving;

  const handleSave = useCallback(async () => {
    if (!dirty || busy) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await saveStudioDocument({ sessionId: draft.sessionId, html: draft.html });
    } catch (error: unknown) {
      setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSaving(false);
    }
  }, [busy, dirty, draft]);

  const handleRevert = useCallback(() => {
    if (busy) return;
    setSaveError(null);
    setDraft((current) => revertStudioEditorDraft(current));
  }, [busy]);

  return (
    <div data-testid="studio-editor-panel" className="flex h-full min-h-0 w-full flex-col">
      <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-zv-line px-3 text-[11px]">
        <span className="truncate font-mono text-zv-muted">{document.fileName}</span>
        <div className="flex items-center gap-2">
          <span
            data-testid="studio-editor-status"
            role="status"
            className={cn('text-[10px]', dirty ? 'text-zv-warning' : 'text-zv-muted')}
          >
            {dirty ? t('studio.editor.unsaved') : t('studio.editor.saved')}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || !dirty}
            onClick={handleRevert}
          >
            {t('studio.editor.revert')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={isSaving}
            disabled={busy || !dirty}
            onClick={() => {
              void handleSave();
            }}
          >
            {t('action.save')}
          </Button>
        </div>
      </div>

      {saveError && (
        <p
          role="alert"
          className="shrink-0 border-b border-zv-line bg-zv-raised px-3 py-1 text-[11px] text-zv-danger"
        >
          {t('studio.editor.saveFailed', { error: saveError })}
        </p>
      )}

      <textarea
        data-testid="studio-editor-textarea"
        aria-label={t('studio.editor.label')}
        aria-keyshortcuts="Control+S Meta+S"
        className="min-h-0 flex-1 resize-none bg-zv-sunken p-3 font-mono text-[11px] leading-relaxed text-zv-secondary outline-none"
        disabled={busy}
        spellCheck={false}
        value={draft.html}
        onChange={(event) => {
          setDraft((current) => updateStudioEditorDraft(current, event.target.value));
        }}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            void handleSave();
          }
        }}
      />

      <div className="flex h-6 shrink-0 items-center justify-end border-t border-zv-line px-3 font-mono text-[10px] text-zv-muted">
        <span>{t('studio.editor.charCount', { count: draft.html.length })}</span>
      </div>
    </div>
  );
};
