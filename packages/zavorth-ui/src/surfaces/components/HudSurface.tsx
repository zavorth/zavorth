import React, { useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n/react';
import { HUD_GEOMETRY, hudTranscriptHeight } from '../geometry/HudGeometry';
import type { FloatingSurfaceState } from '../types';

export interface HudSurfaceProps {
  readonly state: FloatingSurfaceState;
  readonly title?: string;
  readonly isPinned?: boolean;
  readonly clickThrough?: boolean;
  readonly viewportHeight?: number;
  readonly barHeight?: number;
  readonly contentHeight?: number;
  readonly reducedMotion?: boolean;
  readonly onSubmitPrompt?: (text: string) => void;
  readonly onTogglePin?: (pinned: boolean) => void;
  readonly onDismiss?: () => void;
  readonly children?: React.ReactNode;
  readonly className?: string;
}

export const HudSurface: React.FC<HudSurfaceProps> = ({
  state,
  title,
  isPinned = false,
  clickThrough = false,
  viewportHeight = HUD_GEOMETRY.defaultHeight,
  barHeight = 52,
  contentHeight = 140,
  reducedMotion = false,
  onSubmitPrompt,
  onTogglePin,
  onDismiss,
  children,
  className = '',
}) => {
  const t = useTranslator();
  const [pinned, setPinned] = useState(isPinned);
  const [draft, setDraft] = useState('');
  const resolvedTitle = title ?? t('hud.title');

  if (state === 'hidden') {
    return null;
  }

  const transcriptH = hudTranscriptHeight({
    barHeight,
    contentHeight,
    viewportHeight,
  });

  const handleTogglePin = () => {
    const next = !pinned;
    setPinned(next);
    onTogglePin?.(next);
  };

  const submitDraft = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onSubmitPrompt?.(text);
    setDraft('');
  };

  return (
    <div
      data-testid="floating-surface-hud"
      data-surface-state={state}
      data-pinned={pinned}
      data-click-through={clickThrough}
      aria-label={resolvedTitle}
      style={{
        width: `${HUD_GEOMETRY.width}px`,
        maxWidth: 'calc(100vw - 16px)',
        maxHeight: `${HUD_GEOMETRY.maxHeight}px`,
        display: 'flex',
        pointerEvents: clickThrough ? 'none' : 'auto',
        flexDirection: 'column',
        transition: reducedMotion ? 'none' : 'opacity 180ms ease, transform 180ms ease',
      }}
      className={`relative select-none ${className}`}
    >
      {/* Top Spotlight Bar (theme-matched floating command bar) */}
      <form
        onSubmit={submitDraft}
        className="zv-hud-spotlight-bar"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '8px 12px',
          minHeight: '46px',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--zv-alias-text-muted)',
            flexShrink: 0,
          }}
        >
          <Icon name="chrome.command" size={14} />
        </span>

        <input
          type="text"
          data-testid="hud-composer-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onDismiss?.();
            }
          }}
          placeholder={t('hud.composerPlaceholder')}
          aria-label={resolvedTitle}
          className="zv-hud-input"
          style={{
            flex: 1,
            minWidth: 0,
            background: 'transparent',
            border: 0,
            color: 'var(--zv-alias-text-primary)',
            fontSize: '13px',
            lineHeight: 1.4,
          }}
        />

        <button
          type="submit"
          disabled={!draft.trim()}
          data-testid="hud-submit-button"
          aria-label={t('island.send')}
          className="zv-hud-send-btn"
          style={{
            width: '26px',
            height: '26px',
            borderRadius: '9999px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: 0,
            opacity: draft.trim() ? 1 : 0.32,
            cursor: draft.trim() ? 'pointer' : 'default',
            flexShrink: 0,
          }}
        >
          <Icon name="chrome.arrow-up" size={13} />
        </button>

        <button
          type="button"
          onClick={handleTogglePin}
          data-testid="hud-pin-button"
          className="zv-hud-action-btn"
          style={{
            border: 0,
            borderRadius: '7px',
            padding: '5px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
          }}
          title={pinned ? t('hud.unpin') : t('hud.pin')}
          aria-label={pinned ? t('hud.unpin') : t('hud.pin')}
          aria-pressed={pinned}
        >
          <Icon name="chrome.pin" size={13} />
        </button>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            data-testid="hud-close-button"
            className="zv-hud-action-btn"
            style={{
              border: 0,
              borderRadius: '7px',
              padding: '5px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
            aria-label={t('hud.closeTooltip')}
            title={t('hud.closeTooltip')}
          >
            <Icon name="chrome.x" size={13} />
          </button>
        )}
      </form>

      {/* Hanging Transcript Band Below */}
      <div
        data-testid="hud-transcript-band"
        className="zv-hud-transcript-band"
        style={{
          margin: '0 10px',
          padding: children ? '10px 12px' : '12px 14px',
          maxHeight: `${Math.min(240, Math.max(96, transcriptH))}px`,
          overflowY: 'auto',
          fontSize: '12.5px',
          lineHeight: 1.5,
        }}
      >
        {children ?? (
          <div style={{ color: 'var(--zv-alias-text-muted)', textAlign: 'center', fontSize: '12px' }}>
            {t('hud.empty')}
          </div>
        )}
      </div>
    </div>
  );
};
