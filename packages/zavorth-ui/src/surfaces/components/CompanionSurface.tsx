import React, { useMemo, useState } from 'react';
import { Icon } from '../../icons';
import type { CompanionAnchor } from '../geometry/CompanionGeometry';
import { COMPANION_GEOMETRY } from '../geometry/CompanionGeometry';
import type { SentinelMood } from '../geometry/IslandGeometry';
import { resolveSentinelGlowColor } from '../geometry/IslandGeometry';
import { generateSkinFromColor } from '../skins/SkinGenerator';
import type { FloatingSurfaceState } from '../types';

export interface CompanionSurfaceProps {
  readonly state: FloatingSurfaceState;
  readonly anchor?: CompanionAnchor;
  readonly mood?: SentinelMood;
  readonly accentColor?: string;
  readonly message?: string;
  readonly isCompact?: boolean;
  readonly reducedMotion?: boolean;
  readonly onActionClick?: (actionId: string) => void;
  readonly onDismiss?: () => void;
  readonly className?: string;
}

export const CompanionSurface: React.FC<CompanionSurfaceProps> = ({
  state,
  anchor = 'bottom-right',
  mood = 'idle',
  accentColor = '#10B981',
  message = "I'm supervising your workflow. How can I help?",
  isCompact = false,
  reducedMotion = false,
  onActionClick,
  onDismiss,
  className = '',
}) => {
  const [compact, setCompact] = useState(isCompact);
  const skin = useMemo(() => generateSkinFromColor(accentColor), [accentColor]);
  const glowColor = resolveSentinelGlowColor(mood);

  if (state === 'hidden') {
    return null;
  }

  const handleToggleCompact = () => {
    setCompact((prev) => !prev);
  };

  return (
    <div
      data-testid="floating-surface-companion"
      data-surface-state={state}
      data-anchor={anchor}
      data-compact={compact}
      style={{
        width: compact ? `${COMPANION_GEOMETRY.COMPACT_WIDTH}px` : `${COMPANION_GEOMETRY.EXPANDED_WIDTH}px`,
        transition: reducedMotion ? 'none' : 'all 200ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className={`relative select-none text-[var(--zv-alias-text-primary)] ${className}`}
    >
      {compact ? (
        /* Compact Bubble Mode */
        <button
          type="button"
          onClick={handleToggleCompact}
          data-testid="companion-expand-button"
          aria-label="Expand Companion"
          style={{
            background: `radial-gradient(circle at 35% 35%, ${skin.base[0]}, ${skin.base[1]} 45%, ${skin.base[2]} 80%, ${skin.base[3]})`,
            boxShadow: `0 0 16px ${glowColor}80`,
          }}
          className="w-16 h-16 rounded-full flex items-center justify-center border-2 border-white/30 shadow-2xl hover:scale-105 active:scale-95 transition-transform"
        >
          <div className="w-4 h-4 rounded-full bg-white/80 shadow-inner flex items-center justify-center">
            <div
              style={{ backgroundColor: glowColor }}
              className="w-2 h-2 rounded-full animate-ping opacity-75"
            />
          </div>
        </button>
      ) : (
        /* Expanded Companion Card */
        <div className="rounded-2xl bg-[var(--zv-alias-surface-canvas)]/95 backdrop-blur-md border border-[var(--zv-alias-border-subtle)] shadow-2xl p-4 flex flex-col gap-3">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleCompact}
                title="Collapse to bubble"
                style={{
                  background: `radial-gradient(circle at 35% 35%, ${skin.base[0]}, ${skin.base[1]} 45%, ${skin.base[2]} 80%, ${skin.base[3]})`,
                  boxShadow: `0 0 10px ${glowColor}66`,
                }}
                className="w-8 h-8 rounded-full border border-white/30 shadow shrink-0"
              />
              <span className="text-xs font-semibold">Zavorth Companion</span>
            </div>

            <div className="flex items-center gap-1">
              <span
                style={{ color: glowColor }}
                className="text-[10px] font-mono capitalize px-1.5 py-0.5 rounded bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)]"
              >
                {mood}
              </span>
              {onDismiss && (
                <button
                  type="button"
                  onClick={onDismiss}
                  className="p-1 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)]"
                  aria-label="Dismiss Companion"
                >
                  <Icon name="chrome.x" size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Speech Bubble */}
          <div className="p-3 rounded-xl bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] text-xs text-[var(--zv-alias-text-secondary)] leading-relaxed">
            {message}
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {['review', 'summarize', 'help'].map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => onActionClick?.(act)}
                className="px-2 py-1 rounded-md text-[11px] font-medium bg-[var(--zv-alias-surface-canvas)] hover:bg-[var(--zv-alias-surface-hover)] border border-[var(--zv-alias-border-subtle)] hover:border-[var(--zv-alias-border-default)] transition-colors capitalize"
              >
                {act}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
