import React from 'react';
import { IconAlertTriangle } from '@tabler/icons-react';
import { Button, useTranslator } from '@zavorth/ui';
import type { StudioDocumentState } from '@/core/studio/StudioDocumentContracts';
import { loadStudioDocument } from '@/store/studioDocument';
import { StudioEditorPanel } from './StudioEditorPanel';

export interface StudioEditorTabProps {
  readonly state: StudioDocumentState;
  readonly sessionId: string;
  readonly disabled: boolean;
}

/**
 * The editor tab's honest gate: the editor exists only when a document exists.
 *
 * The loading, empty, and error states are the same document states the
 * preview shows, so the two tabs cannot disagree about whether there is a
 * document to edit.
 */
export const StudioEditorTab: React.FC<StudioEditorTabProps> = ({
  state,
  sessionId,
  disabled,
}) => {
  const t = useTranslator();

  if (state.status === 'ready') {
    return (
      <div className="h-full w-full">
        <StudioEditorPanel document={state.document} disabled={disabled} />
      </div>
    );
  }

  if (state.status === 'loading') {
    return (
      <p role="status" className="text-xs text-zv-muted">
        {t('studio.document.loading')}
      </p>
    );
  }

  if (state.status === 'error') {
    return (
      <div role="alert" className="flex max-w-sm flex-col items-center gap-3.5 text-center">
        <span
          aria-hidden="true"
          className="flex size-9 items-center justify-center rounded-full border border-zv-line bg-zv-raised text-zv-warning"
        >
          <IconAlertTriangle size={17} stroke={1.6} />
        </span>
        <div className="flex flex-col items-center gap-2 px-4">
          <h2 className="m-0 text-[15px] font-semibold tracking-tight text-zv-primary">
            {t('studio.document.errorTitle')}
          </h2>
          <p className="m-0 text-[12px] leading-relaxed text-zv-muted">
            {t('studio.document.errorHint')}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            void loadStudioDocument(sessionId);
          }}
        >
          {t('studio.document.retry')}
        </Button>
      </div>
    );
  }

  return (
    <p className="max-w-xs text-center text-xs leading-relaxed text-zv-muted">
      {t('studio.editor.empty')}
    </p>
  );
};
