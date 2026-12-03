import React, { useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';
import { QUICK_ENTRY_GEOMETRY } from '../geometry/QuickEntryGeometry';
import type { FloatingSurfaceState } from '../types';

export interface QuickEntrySessionOption {
  readonly id: string;
  readonly title: string;
}

export interface QuickEntrySurfaceProps {
  readonly state: FloatingSurfaceState;
  readonly defaultTarget?: string;
  readonly sessions?: readonly QuickEntrySessionOption[];
  readonly isConnected?: boolean;
  readonly placeholder?: string;
  readonly reducedMotion?: boolean;
  readonly onSubmit?: (payload: { text: string; target: string }) => Promise<boolean> | boolean;
  readonly onDismiss?: () => void;
  readonly className?: string;
}

export const QuickEntrySurface: React.FC<QuickEntrySurfaceProps> = ({
  state,
  defaultTarget = 'current',
  sessions = [],
  isConnected = true,
  placeholder,
  reducedMotion = false,
  onSubmit,
  onDismiss,
  className = '',
}) => {
  const t = useTranslator();
  const [draft, setDraft] = useState('');
  const [target, setTarget] = useState(defaultTarget);
  const [isPending, setIsPending] = useState(false);
  const [submitFailed, setSubmitFailed] = useState(false);
  const resolvedPlaceholder = placeholder ?? t('quickEntry.placeholder');

  if (state === 'hidden') {
    return null;
  }

  const submitDraft = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || !isConnected || isPending) return;
    setIsPending(true);
    setSubmitFailed(false);
    try {
      const accepted = (await onSubmit?.({ text, target })) === true;
      if (accepted) {
        setDraft('');
      } else {
        setSubmitFailed(true);
      }
    } catch {
      setSubmitFailed(true);
    } finally {
      setIsPending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!isPending) onDismiss?.();
    }
  };

  const canSubmit = Boolean(draft.trim()) && isConnected && !isPending;

  return (
    <div
      data-testid="floating-surface-quick-entry"
      data-surface-state={state}
      data-connected={isConnected}
      aria-busy={isPending}
      style={{
        width: `${QUICK_ENTRY_GEOMETRY.width}px`,
        maxWidth: 'calc(100vw - 16px)',
        transition: reducedMotion ? 'none' : 'opacity 150ms ease, transform 150ms ease',
      }}
      className={`zv-quick-entry-bar relative mx-auto select-none ${className}`}
    >
      <form onSubmit={submitDraft}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 16px',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              color: 'var(--zv-specific-capsule-muted)',
              fontSize: '18px',
              lineHeight: 1,
              fontWeight: 500,
              flexShrink: 0,
            }}
          >
            ›
          </span>

          <input
            type="text"
            data-testid="quick-entry-input"
            value={draft}
            disabled={!isConnected || isPending}
            onChange={(e) => {
              setDraft(e.target.value);
              setSubmitFailed(false);
            }}
            onKeyDown={handleKeyDown}
            placeholder={isConnected ? resolvedPlaceholder : t('quickEntry.disconnected')}
            autoFocus
            className="zv-quick-entry-input"
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: '14.5px',
              lineHeight: 1.4,
            }}
          />

          <button
            type="submit"
            disabled={!canSubmit}
            data-testid="quick-entry-submit-button"
            aria-label={t('island.send')}
            className="zv-companion-send cursor-pointer"
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '9999px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              opacity: canSubmit ? 1 : 0.32,
              cursor: canSubmit ? 'pointer' : 'not-allowed',
              border: 0,
            }}
          >
            <Icon name="chrome.arrow-up" size={14} />
          </button>
        </div>

        {submitFailed && (
          <p
            role="alert"
            data-testid="quick-entry-submit-error"
            style={{
              margin: 0,
              padding: '0 16px 8px',
              color: 'var(--zv-alias-text-danger)',
              fontSize: '11px',
            }}
          >
            {t('surface.error.promptRejected')}
          </p>
        )}

        <div
          className="zv-quick-entry-footer"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '7px 16px',
            fontSize: '11px',
            color: 'var(--zv-specific-capsule-muted)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <label htmlFor="zv-quick-entry-target" style={{ flexShrink: 0 }}>
              {t('quickEntry.sendTo')}
            </label>
            <select
              id="zv-quick-entry-target"
              data-testid="quick-entry-target-select"
              disabled={!isConnected || isPending}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              onKeyDown={handleKeyDown}
              style={{
                background: 'transparent',
                color: 'var(--zv-specific-capsule-foreground)',
                border: '1px solid var(--zv-specific-capsule-border)',
                borderRadius: '6px',
                padding: '2px 8px',
                fontSize: '11px',
                maxWidth: '240px',
              }}
            >
              <option value="current" style={{ color: 'var(--zv-alias-text-primary)' }}>
                {t('quickEntry.targetCurrent')}
              </option>
              <option value="new" style={{ color: 'var(--zv-alias-text-primary)' }}>
                {t('workspace.newSession')}
              </option>
              {sessions.map((session) => (
                <option key={session.id} value={session.id} style={{ color: 'var(--zv-alias-text-primary)' }}>
                  {session.title}
                </option>
              ))}
            </select>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              fontSize: '10.5px',
              flexShrink: 0,
            }}
          >
            <span>{isPending ? t('common.loading') : `↵ ${t('quickEntry.submit')}`}</span>
            <span>Esc {t('common.dismiss')}</span>
          </div>
        </div>
      </form>
    </div>
  );
};
