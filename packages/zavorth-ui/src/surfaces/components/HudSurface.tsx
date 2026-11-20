import React, { useState } from 'react';
import { Icon } from '../../icons';
import { HUD_GEOMETRY, hudTranscriptHeight } from '../geometry/HudGeometry';
import type { FloatingSurfaceState } from '../types';

export interface HudSurfaceProps {
  readonly state: FloatingSurfaceState;
  readonly title?: string;
  readonly isPinned?: boolean;
  readonly viewportHeight?: number;
  readonly barHeight?: number;
  readonly contentHeight?: number;
  readonly reducedMotion?: boolean;
  readonly onTogglePin?: (pinned: boolean) => void;
  readonly onDismiss?: () => void;
  readonly children?: React.ReactNode;
  readonly className?: string;
}

export const HudSurface: React.FC<HudSurfaceProps> = ({
  state,
  title = 'Zavorth HUD',
  isPinned = false,
  viewportHeight = HUD_GEOMETRY.defaultHeight,
  barHeight = 56,
  contentHeight = 120,
  reducedMotion = false,
  onTogglePin,
  onDismiss,
  children,
  className = '',
}) => {
  const [pinned, setPinned] = useState(isPinned);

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

  return (
    <div
      data-testid="floating-surface-hud"
      data-surface-state={state}
      data-pinned={pinned}
      style={{
        width: `${HUD_GEOMETRY.width}px`,
        maxHeight: `${HUD_GEOMETRY.maxHeight}px`,
        transition: reducedMotion ? 'none' : 'opacity 180ms ease, transform 180ms ease',
      }}
      className={`relative flex flex-col rounded-xl bg-[var(--zv-alias-surface-canvas)]/95 backdrop-blur-md border border-[var(--zv-alias-border-subtle)] shadow-2xl overflow-hidden select-none text-[var(--zv-alias-text-primary)] ${className}`}
    >
      {/* HUD Header Bar */}
      <div className="h-9 px-3 flex items-center justify-between border-b border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]/60 cursor-grab active:cursor-grabbing">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-[var(--zv-alias-accent-solid)] animate-pulse" />
          <span className="text-xs font-semibold tracking-wide">{title}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleTogglePin}
            data-testid="hud-pin-button"
            className={`p-1 rounded text-xs transition-colors ${
              pinned
                ? 'text-[var(--zv-alias-accent-solid)] bg-[var(--zv-alias-surface-selected)]'
                : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)]'
            }`}
            title={pinned ? 'Unpin HUD' : 'Always on top'}
            aria-pressed={pinned}
          >
            <Icon name="chrome.pin" size={14} />
          </button>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              data-testid="hud-close-button"
              className="p-1 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] transition-colors"
              aria-label="Close HUD"
            >
              <Icon name="chrome.x" size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Transcript Band */}
      <div
        style={{ minHeight: `${Math.min(240, transcriptH)}px` }}
        className="flex-1 p-3 overflow-y-auto space-y-2 text-xs text-[var(--zv-alias-text-secondary)]"
      >
        {children ?? (
          <div className="flex items-center justify-center h-full text-center text-[var(--zv-alias-text-muted)] py-6">
            <p>HUD Conversation Stream Active</p>
          </div>
        )}
      </div>

      {/* Composer Bottom Anchor */}
      <div className="p-2 border-t border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)]">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] text-xs text-[var(--zv-alias-text-muted)]">
          <span className="flex-1">Send prompt to HUD...</span>
          <kbd className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--zv-alias-surface-canvas)] border border-[var(--zv-alias-border-subtle)]">
            ↵
          </kbd>
        </div>
      </div>
    </div>
  );
};
