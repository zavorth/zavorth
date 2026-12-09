import React, { useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n/react';
import { HUD_GEOMETRY, hudTranscriptHeight } from '../geometry/HudGeometry';
import type { FloatingSurfaceState } from '../types';

export interface HudSurfaceProps {
  readonly state: FloatingSurfaceState;
  readonly title?: string;
  readonly isPinned?: boolean;
  readonly redacted?: boolean;
  readonly clickThrough?: boolean;
  readonly viewportHeight?: number;
  readonly barHeight?: number;
  readonly contentHeight?: number;
  readonly reducedMotion?: boolean;
  readonly onSubmitPrompt?: (text: string) => void;
  readonly onTogglePin?: (pinned: boolean) => void;
  readonly onToggleRedact?: (redacted: boolean) => void;
  readonly onDismiss?: () => void;
  readonly children?: React.ReactNode;
  readonly className?: string;
}

export const HudSurface: React.FC<HudSurfaceProps> = ({
  state,
  title,
  isPinned = false,
  redacted: redactedProp = false,
  clickThrough = false,
  viewportHeight = HUD_GEOMETRY.defaultHeight,
  barHeight = 52,
  contentHeight = 140,
  reducedMotion = false,
  onSubmitPrompt,
  onTogglePin,
  onToggleRedact,
  onDismiss,
  children,
  className = '',
}) => {
  const t = useTranslator();
  const [pinned, setPinned] = useState(isPinned);
  const [redacted, setRedacted] = useState(redactedProp);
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
      data-redacted={redacted}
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
      {/* Top Spotlight Bar (legacy hud-shell anchors composer on top) */}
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
            width: '7px',
            height: '7px',
            borderRadius: '9999px',
            backgroundColor: 'var(--zv-specific-glass-bar)',
            flexShrink: 0,
          }}
        />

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
            color: 'var(--zv-specific-capsule-foreground)',
            fontSize: '13px',
            lineHeight: 1.4,
          }}
        />

        <button
          type="submit"
          disabled={!draft.trim()}
          data-testid="hud-submit-button"
          aria-label={t('island.send')}
          className="zv-companion-send"
          style={{
            width: '24px',
            height: '24px',
            borderRadius: '9999px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: 0,
            opacity: draft.trim() ? 1 : 0.3,
            cursor: draft.trim() ? 'pointer' : 'default',
            flexShrink: 0,
          }}
        >
          <Icon name="chrome.arrow-up" size={12} />
        </button>

        <button
          type="button"
          onClick={handleTogglePin}
          data-testid="hud-pin-button"
          style={{
            color: pinned ? 'var(--zv-specific-glass-bar)' : 'var(--zv-specific-capsule-muted)',
            background: pinned ? 'var(--zv-specific-capsule-hover)' : 'transparent',
            border: 0,
            borderRadius: '6px',
            padding: '4px',
            cursor: 'pointer',
            flexShrink: 0,
          }}
          title={pinned ? t('hud.unpin') : t('hud.pin')}
          aria-label={pinned ? t('hud.unpin') : t('hud.pin')}
          aria-pressed={pinned}
        >
          <Icon name="chrome.pin" size={13} />
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !redacted;
            setRedacted(next);
            onToggleRedact?.(next);
          }}
          data-testid="hud-redact-button"
          style={{
            color: redacted ? 'var(--zv-specific-glass-bar)' : 'var(--zv-specific-capsule-muted)',
            background: redacted ? 'var(--zv-specific-capsule-hover)' : 'transparent',
            border: 0,
            borderRadius: '6px',
            padding: '4px',
            cursor: 'pointer',
            flexShrink: 0,
          }}
          title={redacted ? 'Show HUD transcript' : 'Redact HUD transcript'}
          aria-label={redacted ? 'Show HUD transcript' : 'Redact HUD transcript'}
          aria-pressed={redacted}
        >
          <Icon name={redacted ? 'chrome.eye-off' : 'chrome.eye'} size={13} />
        </button>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            data-testid="hud-close-button"
            style={{
              color: 'var(--zv-specific-capsule-muted)',
              background: 'transparent',
              border: 0,
              borderRadius: '6px',
              padding: '4px',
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

      {/* Hanging Translucent Transcript Band Below */}
      <div
        data-testid="hud-transcript-band"
        className="zv-hud-transcript-band"
        style={{
          margin: '0 10px',
          padding: children ? '10px 14px' : '12px 14px',
          maxHeight: `${Math.min(240, Math.max(96, transcriptH))}px`,
          overflowY: 'auto',
          fontSize: '12.5px',
          lineHeight: 1.5,
          filter: redacted ? 'blur(6px)' : 'none',
          transition: reducedMotion ? undefined : 'filter 140ms ease',
        }}
      >
        {children ?? (
          <div style={{ color: 'var(--zv-specific-capsule-muted)', textAlign: 'center', fontSize: '12px' }}>
            {t('hud.empty')}
          </div>
        )}
      </div>
    </div>
  );
};
