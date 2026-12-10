import React, { useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';

export interface ActionUndoReceiptProps {
  readonly id: string;
  readonly summary: string;
  readonly details?: string;
  readonly undoLabel?: string;
  readonly undoneLabel?: string;
  readonly onUndo?: () => void | Promise<void>;
  readonly className?: string;
}

/**
 * Quiet 1-line inline receipt for direct user-requested changes (instructions,
 * memory, settings) that apply immediately with 1-click Undo and optional detail
 * expansion.
 */
export const ActionUndoReceipt: React.FC<ActionUndoReceiptProps> = ({
  id,
  summary,
  details,
  undoLabel,
  undoneLabel,
  onUndo,
  className = '',
}) => {
  const t = useTranslator();
  const [expanded, setExpanded] = useState(false);
  const [undone, setUndone] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleUndo = async () => {
    if (undone || busy) return;
    setBusy(true);
    try {
      await onUndo?.();
      setUndone(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid={`action-undo-receipt-${id}`}
      data-undone={undone ? 'true' : 'false'}
      className={`my-1.5 w-full max-w-[540px] rounded-xl border border-zv-line-subtle bg-zv-raised/70 text-[12px] text-zv-primary overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between gap-2.5 px-3 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Icon
            name={undone ? 'chrome.arrow-back-up' : 'chrome.check'}
            size={13}
            className="text-zv-muted shrink-0"
          />
          <span className={`truncate ${undone ? 'line-through text-zv-muted' : 'text-zv-secondary'}`}>
            {summary}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {details && (
            <button
              type="button"
              data-testid={`action-undo-details-toggle-${id}`}
              onClick={() => setExpanded((prev) => !prev)}
              className="rounded-md px-1.5 py-0.5 text-[11px] text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            >
              {expanded ? t('action.close') : t('action.expand')}
            </button>
          )}
          {onUndo && (
            <button
              type="button"
              data-testid={`action-undo-btn-${id}`}
              disabled={undone || busy}
              onClick={() => void handleUndo()}
              className="rounded-md border border-zv-line bg-zv-canvas px-2 py-0.5 text-[11px] font-medium text-zv-primary hover:bg-zv-hover disabled:opacity-45 disabled:cursor-default transition-colors cursor-pointer"
            >
              {undone ? (undoneLabel ?? t('conversations.rejected')) : (undoLabel ?? t('action.reset'))}
            </button>
          )}
        </div>
      </div>

      {expanded && details && (
        <div
          data-testid={`action-undo-details-${id}`}
          className="border-t border-zv-line-subtle bg-zv-canvas/60 px-3 py-2 text-[11.5px] font-mono text-zv-muted whitespace-pre-wrap"
        >
          {details}
        </div>
      )}
    </div>
  );
};
