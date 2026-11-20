import React, { useMemo, useState } from 'react';
import { Icon } from '../../icons';
import type {
  DockMode,
  DockViewType,
  SentinelMood,
} from '../geometry/IslandGeometry';
import {
  computeDockDimensions,
  computeSentinelPlacement,
  resolveSentinelGlowColor,
  resolveSentinelGlowOpacity,
} from '../geometry/IslandGeometry';
import { generateSkinFromColor } from '../skins/SkinGenerator';
import type { FloatingSurfaceState } from '../types';

export interface IslandSurfaceProps {
  readonly state: FloatingSurfaceState;
  readonly mode?: DockMode;
  readonly view?: DockViewType;
  readonly mood?: SentinelMood;
  readonly accentColor?: string;
  readonly agentName?: string;
  readonly statusText?: string;
  readonly reducedMotion?: boolean;
  readonly onToggleMode?: (nextMode: DockMode) => void;
  readonly onDismiss?: () => void;
  readonly className?: string;
}

export const IslandSurface: React.FC<IslandSurfaceProps> = ({
  state,
  mode = 'compact',
  view = 'overview',
  mood = 'working',
  accentColor = '#10B981',
  agentName = 'Zavorth Sentinel',
  statusText = 'Ready for instructions',
  reducedMotion = false,
  onToggleMode,
  onDismiss,
  className = '',
}) => {
  const [internalMode, setInternalMode] = useState<DockMode>(mode);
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

  return (
    <div
      data-testid="floating-surface-island"
      data-surface-state={state}
      data-dock-mode={activeMode}
      data-dock-view={view}
      style={{
        width: `${dimensions.width}px`,
        minHeight: `${dimensions.height}px`,
        transition: reducedMotion ? 'none' : 'all 200ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className={`relative mx-auto rounded-2xl bg-[var(--zv-alias-surface-canvas)] border border-[var(--zv-alias-border-subtle)] shadow-2xl overflow-hidden select-none text-[var(--zv-alias-text-primary)] ${className}`}
    >
      {/* Sentinel Top Bar */}
      <div
        onClick={handleToggle}
        className="h-8 px-3 flex items-center justify-between cursor-pointer hover:bg-[var(--zv-alias-surface-hover)] transition-colors"
      >
        <div className="flex items-center gap-2">
          {/* Procedural Orb */}
          <div
            data-testid="island-sentinel-orb"
            style={{
              width: `${sentinelPlacement.diameter}px`,
              height: `${sentinelPlacement.diameter}px`,
              background: `radial-gradient(circle at 35% 35%, ${skin.base[0]}, ${skin.base[1]} 40%, ${skin.base[2]} 75%, ${skin.base[3]})`,
              boxShadow: `0 0 12px ${glowColor}${Math.round(glowOpacity * 255)
                .toString(16)
                .padStart(2, '0')}`,
            }}
            className="rounded-full shrink-0 border border-white/20 transition-all duration-300"
          />
          <span className="text-xs font-semibold tracking-wide truncate max-w-[140px]">
            {agentName}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[10px] px-1.5 py-0.5 rounded font-mono bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border border-[var(--zv-alias-border-subtle)]">
            {activeMode}
          </span>
          {onDismiss && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDismiss();
              }}
              className="p-1 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)]"
              aria-label="Dismiss Island"
            >
              <Icon name="chrome.x" size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Expanded Content Stage */}
      {activeMode === 'expanded' && (
        <div className="p-3 border-t border-[var(--zv-alias-border-subtle)] space-y-2">
          <p className="text-xs text-[var(--zv-alias-text-secondary)]">{statusText}</p>
          <div className="flex items-center justify-between text-[11px] text-[var(--zv-alias-text-muted)] pt-1">
            <span className="inline-flex items-center gap-1">
              <span
                style={{ backgroundColor: glowColor }}
                className="w-2 h-2 rounded-full inline-block"
              />
              Mood: {mood}
            </span>
            <span className="font-mono text-[10px]">View: {view}</span>
          </div>
        </div>
      )}
    </div>
  );
};
