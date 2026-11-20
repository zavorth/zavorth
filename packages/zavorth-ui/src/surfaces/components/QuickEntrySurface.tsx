import React, { useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';
import { QUICK_ENTRY_GEOMETRY } from '../geometry/QuickEntryGeometry';
import type { FloatingSurfaceState } from '../types';

export interface QuickEntrySurfaceProps {
  readonly state: FloatingSurfaceState;
  readonly defaultTarget?: string;
  readonly isConnected?: boolean;
  readonly placeholder?: string;
  readonly reducedMotion?: boolean;
  readonly onSubmit?: (payload: { text: string; target: string }) => void;
  readonly onDismiss?: () => void;
  readonly className?: string;
}

export const QuickEntrySurface: React.FC<QuickEntrySurfaceProps> = ({
  state,
  defaultTarget = 'current',
  isConnected = true,
  placeholder = 'Ask Zavorth anything or type a prompt...',
  reducedMotion = false,
  onSubmit,
  onDismiss,
  className = '',
}) => {
  const t = useTranslator();
  const [draft, setDraft] = useState('');
  const [target, setTarget] = useState(defaultTarget);

  if (state === 'hidden') {
    return null;
  }

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || !isConnected) return;
    onSubmit?.({ text, target });
    setDraft('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onDismiss?.();
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div
      data-testid="floating-surface-quick-entry"
      data-surface-state={state}
      data-connected={isConnected}
      style={{
        width: `${QUICK_ENTRY_GEOMETRY.width}px`,
        transition: reducedMotion ? 'none' : 'opacity 150ms ease, transform 150ms ease',
      }}
      className={`relative mx-auto rounded-2xl bg-[var(--zv-alias-surface-canvas)]/95 backdrop-blur-xl border border-[var(--zv-alias-border-default)] shadow-2xl p-4 text-[var(--zv-alias-text-primary)] select-none ${className}`}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        {/* Top Header: Target Picker + Dismiss */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold tracking-wide">Quick Entry</span>
            <div className="inline-flex rounded-lg bg-[var(--zv-alias-surface-sunken)] p-0.5 border border-[var(--zv-alias-border-subtle)] text-[11px]">
              <button
                type="button"
                onClick={() => setTarget('current')}
                className={`px-2 py-0.5 rounded-md transition-colors ${
                  target === 'current'
                    ? 'bg-[var(--zv-alias-surface-selected)] text-[var(--zv-alias-text-primary)] font-medium shadow-xs'
                    : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
                }`}
              >
                Current Chat
              </button>
              <button
                type="button"
                onClick={() => setTarget('new')}
                className={`px-2 py-0.5 rounded-md transition-colors ${
                  target === 'new'
                    ? 'bg-[var(--zv-alias-surface-selected)] text-[var(--zv-alias-text-primary)] font-medium shadow-xs'
                    : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
                }`}
              >
                {t('sidebar.newChat')}
              </button>
            </div>
          </div>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="p-1 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)]"
              aria-label="Dismiss Quick Entry"
            >
              <Icon name="chrome.x" size={14} />
            </button>
          )}
        </div>

        {/* Text Area */}
        <textarea
          data-testid="quick-entry-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={3}
          autoFocus
          className="w-full resize-none rounded-xl bg-[var(--zv-alias-surface-sunken)]/70 border border-[var(--zv-alias-border-subtle)] p-3 text-xs text-[var(--zv-alias-text-primary)] placeholder-[var(--zv-alias-text-muted)] focus:outline-hidden focus:border-[var(--zv-alias-accent-solid)] focus:ring-1 focus:ring-[var(--zv-alias-accent-solid)] transition-all"
        />

        {/* Bottom Actions and Tips */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-2 text-[10px] text-[var(--zv-alias-text-muted)] font-mono">
            <span>
              <kbd className="px-1 py-0.5 rounded bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)]">
                ↵
              </kbd>{' '}
              Submit
            </span>
            <span>
              <kbd className="px-1 py-0.5 rounded bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)]">
                Esc
              </kbd>{' '}
              {t('common.dismiss')}
            </span>
          </div>

          <button
            type="submit"
            disabled={!draft.trim() || !isConnected}
            data-testid="quick-entry-submit-button"
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--zv-alias-accent-solid)] text-[var(--zv-alias-accent-contrast)] hover:opacity-90 active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow"
          >
            Send Prompt
          </button>
        </div>
      </form>
    </div>
  );
};
