import React from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconPuzzle, IconRefresh } from '@tabler/icons-react';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';

export interface UnsupportedWidgetStateProps {
  readonly widget: DesktopWidgetSpec;
  /** When set, offers a recoverable retry instead of a dead end. */
  readonly onRetry?: () => void;
}

/**
 * The honest state for a specification this surface cannot render.
 *
 * It names the template the model sent, so the next turn can correct the
 * report instead of guessing why the bubble is empty.
 */
export const UnsupportedWidgetState: React.FC<UnsupportedWidgetStateProps> = ({ widget, onRetry }) => {
  const t = useTranslator();
  const template = widget.template ?? '—';

  return (
    <div
      data-testid="prism-widget-unsupported"
      className="flex items-start gap-2.5 p-4 text-zv-primary"
    >
      <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg border border-zv-line-subtle bg-zv-sunken text-zv-muted">
        <IconPuzzle size={13} />
      </span>
      <div className="min-w-0 pr-20">
        <div className="text-[13px] font-semibold text-zv-primary">
          {t('prism.widget.unsupported.title')}
        </div>
        <p className="mt-0.5 text-[12px] leading-relaxed text-zv-muted">
          {t('prism.widget.unsupported.description', { template })}
        </p>
        <code className="mt-1.5 inline-block rounded bg-zv-sunken px-1.5 py-0.5 font-mono text-[10.5px] text-zv-secondary">
          {template}
        </code>
        {onRetry && (
          <button
            type="button"
            data-testid="prism-widget-retry"
            onClick={onRetry}
            className="mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-zv-accent transition-colors hover:bg-zv-hover cursor-pointer"
          >
            <IconRefresh size={12} />
            <span>{t('prism.widget.reload')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
