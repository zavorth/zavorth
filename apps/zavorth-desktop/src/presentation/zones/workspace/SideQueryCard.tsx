import React from 'react';
import { useStore } from '@nanostores/react';
import { IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $activeSideQuery,
  clearActiveSideQuery,
} from '@/core/workspace/previewOverlayStore';
import { MarkdownRenderer } from './MarkdownRenderer';

export const SideQueryCard: React.FC = () => {
  const t = useTranslator();
  const sideQuery = useStore($activeSideQuery);
  if (!sideQuery) return null;

  return (
    <div
      data-testid="side-query-card"
      className="mb-4 rounded-xl border border-zv-line bg-zv-raised px-4 py-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-zv-muted">
            Side question
          </div>
          <div className="mt-0.5 text-[13px] font-medium text-zv-primary" data-testid="side-query-text">
            {sideQuery.query}
          </div>
        </div>
        <button
          type="button"
          aria-label={t('common.dismiss')}
          data-testid="side-query-dismiss"
          className="shrink-0 rounded-md p-1 text-zv-muted hover:text-zv-primary"
          onClick={() => clearActiveSideQuery()}
        >
          <IconX size={14} />
        </button>
      </div>
      {sideQuery.status === 'loading' && (
        <div className="mt-2 text-[12px] text-zv-muted" data-testid="side-query-loading">
          {t('companion.thinking')}
        </div>
      )}
      {sideQuery.status === 'ready' && (
        <div className="mt-2 text-[13px] leading-relaxed text-zv-secondary" data-testid="side-query-answer">
          <MarkdownRenderer content={sideQuery.answer} />
        </div>
      )}
      {sideQuery.status === 'error' && (
        <div className="mt-2 text-[12px] text-zv-danger" data-testid="side-query-error" role="alert">
          {sideQuery.error || 'Side question failed.'}
        </div>
      )}
    </div>
  );
};
