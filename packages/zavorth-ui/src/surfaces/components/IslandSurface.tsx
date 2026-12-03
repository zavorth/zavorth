import React, { useMemo, useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n/react';
import type { MessageKey } from '../../i18n/catalog';
import {
  computeDockDimensions,
  computeSentinelPlacement,
  resolveSentinelGlowColor,
  resolveSentinelGlowOpacity,
  type DockMode,
  type DockViewType,
  type SentinelMood,
} from '../geometry/IslandGeometry';
import { generateSkinFromColor } from '../skins/SkinGenerator';
import type { FloatingSurfaceState } from '../types';

const DOCK_MODE_KEYS: Readonly<Record<DockMode, MessageKey>> = {
  hidden: 'action.hide',
  compact: 'island.mode.compact',
  expanded: 'island.mode.expanded',
};

const SENTINEL_MOOD_KEYS: Readonly<Record<SentinelMood, MessageKey>> = {
  idle: 'island.mood.idle',
  working: 'island.mood.working',
  thinking: 'island.mood.thinking',
  searching: 'island.view.searching',
  approval: 'island.view.approval',
  error: 'island.view.error',
  finished: 'island.view.finished',
  ratelimit: 'island.mood.alert',
  sleeping: 'wakeIndicator.idle',
  dizzy: 'island.view.confused',
};

const DOCK_VIEW_KEYS: Readonly<Record<DockViewType, MessageKey>> = {
  overview: 'island.view.overview',
  empty: 'island.view.empty',
  approval: 'island.view.approval',
  question: 'island.view.question',
  error: 'island.view.error',
  finished: 'island.view.finished',
  confused: 'island.view.confused',
  upload: 'island.view.upload',
  uploading: 'island.view.uploading',
  choose: 'island.view.choose',
  mail: 'island.view.mail',
  prompt: 'island.view.prompt',
  searching: 'island.view.searching',
  result: 'island.view.result',
  note: 'island.view.note',
  settings: 'island.view.settings',
  plan: 'island.view.plan',
  greeting: 'island.view.greeting',
};

export interface IslandViewPayload {
  readonly title?: string;
  readonly detail?: string;
  readonly timerSec?: number;
  readonly progressPct?: number;
  readonly options?: readonly string[];
  readonly steps?: readonly string[];
  readonly query?: string;
  readonly approvalId?: string;
  readonly serverRequestId?: string;
  readonly sessionId?: string;
  readonly path?: string;
  readonly resultUrl?: string;
  readonly mailId?: string;
  readonly itemId?: string;
}

export interface IslandSurfaceProps {
  readonly state: FloatingSurfaceState;
  readonly mode?: DockMode;
  readonly view?: DockViewType;
  readonly mood?: SentinelMood;
  readonly accentColor?: string;
  readonly agentName?: string;
  readonly statusText?: string;
  readonly viewPayload?: IslandViewPayload;
  readonly reducedMotion?: boolean;
  readonly onToggleMode?: (nextMode: DockMode) => void;
  readonly onDismiss?: () => void;
  readonly onViewAction?: (action: string, data?: Readonly<Record<string, unknown>>) => void;
  readonly className?: string;
}

export const IslandSurface: React.FC<IslandSurfaceProps> = ({
  state,
  mode = 'compact',
  view = 'overview',
  mood = 'working',
  accentColor = '#10B981',
  agentName = 'Zavorth Sentinel',
  statusText,
  viewPayload,
  reducedMotion = false,
  onToggleMode,
  onDismiss,
  onViewAction,
  className = '',
}) => {
  const t = useTranslator();
  const [internalMode, setInternalMode] = useState<DockMode>(mode);
  const [inputDraft, setInputDraft] = useState('');
  const activeMode = mode !== 'hidden' ? mode : internalMode;

  const skin = useMemo(() => generateSkinFromColor(accentColor), [accentColor]);
  const dimensions = useMemo(
    () => computeDockDimensions(activeMode, view),
    [activeMode, view],
  );
  const sentinelPlacement = useMemo(
    () => computeSentinelPlacement(activeMode, view, dimensions.height),
    [activeMode, view, dimensions.height],
  );

  const glowColor = resolveSentinelGlowColor(mood);
  const glowOpacity = resolveSentinelGlowOpacity(mood);

  if (state === 'hidden') {
    return null;
  }

  const handleToggle = () => {
    const next = activeMode === 'compact' ? 'expanded' : 'compact';
    setInternalMode(next);
    onToggleMode?.(next);
  };

  const orbDiameter = Math.min(activeMode === 'compact' ? 20 : 24, sentinelPlacement.diameter);
  const glowHex = Math.round(glowOpacity * 215)
    .toString(16)
    .padStart(2, '0');
  const stageExpanded = activeMode === 'expanded' || view !== 'overview';

  const primaryButtonStyle: React.CSSProperties = {
    backgroundColor: 'var(--zv-specific-glass-send-bg)',
    color: 'var(--zv-specific-glass-send-fg)',
    border: 0,
    borderRadius: '7px',
    padding: '5px 11px',
    fontSize: '11.5px',
    fontWeight: 600,
    cursor: 'pointer',
  };

  const secondaryChipStyle: React.CSSProperties = {
    borderRadius: '7px',
    padding: '5px 10px',
    fontSize: '11.5px',
    fontWeight: 500,
    cursor: 'pointer',
  };

  return (
    <div
      data-testid="floating-surface-island"
      data-surface-state={state}
      data-dock-mode={activeMode}
      data-dock-view={view}
      style={{
        width: `${dimensions.width}px`,
        maxWidth: 'calc(100vw - 12px)',
        minHeight: `${dimensions.height}px`,
        transition: reducedMotion ? 'none' : 'all 200ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className={`zv-island-notch relative mx-auto select-none ${className}`}
    >
      {/* Top-Notch Sentinel Strip */}
      <div
        role="button"
        tabIndex={0}
        aria-label={t(DOCK_MODE_KEYS[activeMode])}
        onClick={handleToggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleToggle();
          }
        }}
        style={{
          height: '36px',
          padding: '0 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
          {/* Luminous Sentinel Iris (obsidian recessed dot with mood halo) */}
          <div
            data-testid="island-sentinel-orb"
            style={{
              width: `${orbDiameter}px`,
              height: `${orbDiameter}px`,
              borderRadius: '9999px',
              background: `radial-gradient(circle at 42% 38%, ${skin.base[0]} 0%, ${glowColor} 45%, var(--zv-specific-notch-bg) 96%)`,
              boxShadow: `0 0 12px ${glowColor}${glowHex}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <div
              aria-hidden="true"
              style={{
                width: '40%',
                height: '28%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span
                style={{
                  width: '2.5px',
                  height: '3.5px',
                  borderRadius: '9999px',
                  backgroundColor: 'var(--zv-specific-glass-send-bg)',
                  opacity: 0.92,
                }}
              />
              <span
                style={{
                  width: '2.5px',
                  height: '3.5px',
                  borderRadius: '9999px',
                  backgroundColor: 'var(--zv-specific-glass-send-bg)',
                  opacity: 0.92,
                }}
              />
            </div>
          </div>

          <span
            style={{
              fontSize: '12.5px',
              fontWeight: 600,
              letterSpacing: '-0.01em',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {agentName}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11px',
              color: 'var(--zv-specific-capsule-muted)',
            }}
          >
            <span
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '9999px',
                backgroundColor: glowColor,
                boxShadow: `0 0 8px ${glowColor}`,
              }}
            />
            {t(SENTINEL_MOOD_KEYS[mood])}
          </span>

          {onDismiss && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDismiss();
              }}
              style={{
                color: 'var(--zv-specific-capsule-muted)',
                background: 'transparent',
                border: 0,
                padding: '3px',
                borderRadius: '9999px',
                cursor: 'pointer',
              }}
              aria-label={t('island.dismiss')}
            >
              <Icon name="chrome.x" size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Expanded / Interactive Notch Stage */}
      {stageExpanded && (
        <div
          data-testid={`island-view-${view}`}
          className="zv-island-notch__card"
          style={{
            padding: '10px 14px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '9px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 600 }}>
              {viewPayload?.title ?? t(DOCK_VIEW_KEYS[view])}
            </span>
            <span style={{ fontSize: '10.5px', color: 'var(--zv-specific-capsule-muted)', fontFamily: 'var(--zv-font-mono)' }}>
              {viewPayload?.timerSec !== undefined && viewPayload.timerSec > 0 ? `${viewPayload.timerSec}s` : t(DOCK_VIEW_KEYS[view])}
            </span>
          </div>

          <p style={{ fontSize: '12px', lineHeight: 1.45, color: 'var(--zv-specific-capsule-muted)', margin: 0 }}>
            {viewPayload?.detail ?? statusText ?? t('island.ready')}
          </p>

          {view === 'approval' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '2px' }}>
              <button
                type="button"
                data-testid="island-action-approve"
                onClick={() => onViewAction?.('approve')}
                style={primaryButtonStyle}
              >
                {t('action.approve')}
              </button>
              <button
                type="button"
                data-testid="island-action-deny"
                onClick={() => onViewAction?.('deny')}
                className="zv-island-notch__chip"
                style={secondaryChipStyle}
              >
                {t('action.deny')}
              </button>
            </div>
          )}

          {(view === 'question' || view === 'prompt') && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingTop: '2px' }}>
              <input
                type="text"
                data-testid={`island-input-${view}`}
                value={inputDraft}
                placeholder={t('island.typePlaceholder')}
                onChange={(e) => setInputDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const val = inputDraft.trim();
                    if (!val) return;
                    onViewAction?.(view === 'question' ? 'answer-question' : 'submit-prompt', { text: val });
                    setInputDraft('');
                  }
                }}
                className="zv-island-notch__chip"
                style={{
                  flex: 1,
                  padding: '5px 8px',
                  fontSize: '12px',
                  borderRadius: '7px',
                  outline: 'none',
                }}
              />
              <button
                type="button"
                data-testid={`island-submit-${view}`}
                onClick={() => {
                  const val = inputDraft.trim();
                  if (!val) return;
                  onViewAction?.(view === 'question' ? 'answer-question' : 'submit-prompt', { text: val });
                  setInputDraft('');
                }}
                style={primaryButtonStyle}
              >
                {t('island.send')}
              </button>
            </div>
          )}

          {view === 'error' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '2px' }}>
              <button
                type="button"
                data-testid="island-action-retry"
                onClick={() => onViewAction?.('retry')}
                style={{
                  ...secondaryChipStyle,
                  backgroundColor: 'var(--zv-alias-danger-soft)',
                  color: 'var(--zv-alias-text-danger)',
                  border: '1px solid var(--zv-alias-border-danger)',
                }}
              >
                {t('action.retry')}
              </button>
              <button
                type="button"
                data-testid="island-action-dismiss-error"
                onClick={() => onViewAction?.('dismiss-error')}
                className="zv-island-notch__chip"
                style={secondaryChipStyle}
              >
                {t('action.dismiss')}
              </button>
            </div>
          )}

          {view === 'choose' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', paddingTop: '2px' }}>
              {(viewPayload?.options ?? [t('island.optionA'), t('island.optionB')]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  data-testid={`island-choose-${opt}`}
                  onClick={() => onViewAction?.('choose-option', { option: opt })}
                  className="zv-island-notch__chip"
                  style={secondaryChipStyle}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}

          {view === 'upload' && (
            <div>
              <button
                type="button"
                data-testid="island-action-upload"
                onClick={() => onViewAction?.('select-upload')}
                className="zv-island-notch__chip"
                style={secondaryChipStyle}
              >
                {t('island.upload')}
              </button>
            </div>
          )}

          {view === 'uploading' && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', paddingTop: '2px' }}>
              <span data-testid="island-upload-progress" style={{ fontSize: '11.5px', fontFamily: 'var(--zv-font-mono)' }}>
                {viewPayload?.progressPct ?? 0}%
              </span>
              <button
                type="button"
                data-testid="island-action-cancel-upload"
                onClick={() => onViewAction?.('cancel-upload')}
                className="zv-island-notch__chip"
                style={secondaryChipStyle}
              >
                {t('action.cancel')}
              </button>
            </div>
          )}

          {view === 'searching' && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', paddingTop: '2px' }}>
              <span style={{ fontSize: '11px', fontFamily: 'var(--zv-font-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {viewPayload?.query ?? statusText}
              </span>
              <button
                type="button"
                data-testid="island-action-stop-search"
                onClick={() => onViewAction?.('stop-search')}
                className="zv-island-notch__chip"
                style={secondaryChipStyle}
              >
                {t('island.stop')}
              </button>
            </div>
          )}

          {view === 'result' && (
            <div>
              <button
                type="button"
                data-testid="island-action-open-result"
                onClick={() => onViewAction?.('open-result')}
                style={primaryButtonStyle}
              >
                {t('action.open')}
              </button>
            </div>
          )}

          {view === 'mail' && (
            <div>
              <button
                type="button"
                data-testid="island-action-mark-mail"
                onClick={() => onViewAction?.('mark-mail-read')}
                className="zv-island-notch__chip"
                style={secondaryChipStyle}
              >
                {t('island.markRead')}
              </button>
            </div>
          )}

          {view === 'plan' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '2px' }}>
              {viewPayload?.steps && viewPayload.steps.length > 0 && (
                <ul style={{ fontSize: '11px', paddingLeft: '16px', margin: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  {viewPayload.steps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ul>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  data-testid="island-action-approve-plan"
                  onClick={() => onViewAction?.('approve-plan')}
                  style={primaryButtonStyle}
                >
                  {t('island.approvePlan')}
                </button>
                <button
                  type="button"
                  data-testid="island-action-revise-plan"
                  onClick={() => onViewAction?.('revise-plan')}
                  className="zv-island-notch__chip"
                  style={secondaryChipStyle}
                >
                  {t('island.revisePlan')}
                </button>
              </div>
            </div>
          )}

          {(view === 'empty' ||
            view === 'finished' ||
            view === 'confused' ||
            view === 'note' ||
            view === 'settings' ||
            view === 'greeting') && (
            <div>
              <button
                type="button"
                data-testid={`island-action-${view}`}
                onClick={() => onViewAction?.(`action-${view}`)}
                className="zv-island-notch__chip"
                style={secondaryChipStyle}
              >
                {viewPayload?.title ?? t(DOCK_VIEW_KEYS[view])}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
