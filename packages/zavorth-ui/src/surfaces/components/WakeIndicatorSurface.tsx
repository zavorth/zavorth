import React from 'react';
import { Icon } from '../../icons';
import { WAKE_INDICATOR_GEOMETRY } from '../geometry/WakeIndicatorGeometry';
import type { FloatingSurfaceState } from '../types';

export type WakeIndicatorVoiceStatus =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'detected';

export interface WakeIndicatorSurfaceProps {
  readonly state: FloatingSurfaceState;
  readonly voiceStatus?: WakeIndicatorVoiceStatus;
  readonly transcriptText?: string;
  readonly reducedMotion?: boolean;
  readonly onDismiss?: () => void;
  readonly className?: string;
}

export const WakeIndicatorSurface: React.FC<WakeIndicatorSurfaceProps> = ({
  state,
  voiceStatus = 'listening',
  transcriptText,
  reducedMotion = false,
  onDismiss,
  className = '',
}) => {
  if (state === 'hidden') {
    return null;
  }

  const isCapturing = voiceStatus === 'listening';
  const isThinking = voiceStatus === 'thinking';
  const isSpeaking = voiceStatus === 'speaking';

  return (
    <div
      data-testid="floating-surface-wake-indicator"
      data-surface-state={state}
      data-voice-status={voiceStatus}
      style={{
        width: `${WAKE_INDICATOR_GEOMETRY.width}px`,
        height: `${WAKE_INDICATOR_GEOMETRY.height}px`,
        borderRadius: `${WAKE_INDICATOR_GEOMETRY.cornerRadius}px`,
        transition: reducedMotion ? 'none' : 'opacity 150ms ease, transform 150ms ease',
      }}
      className={`relative mx-auto px-4 flex items-center justify-between bg-[var(--zv-alias-surface-canvas)]/95 backdrop-blur-md border border-[var(--zv-alias-border-subtle)] shadow-2xl text-[var(--zv-alias-text-primary)] select-none ${className}`}
    >
      {/* Microphone Indicator + Wave Pulse */}
      <div className="flex items-center gap-2.5">
        <div className="relative flex items-center justify-center">
          <div
            className={`w-3 h-3 rounded-full ${
              isCapturing
                ? 'bg-emerald-500 ring-4 ring-emerald-500/20'
                : isThinking
                  ? 'bg-indigo-500 ring-4 ring-indigo-500/20'
                  : isSpeaking
                    ? 'bg-amber-500 ring-4 ring-amber-500/20'
                    : 'bg-emerald-400'
            } ${!reducedMotion && (isCapturing || isThinking) ? 'animate-pulse' : ''}`}
          />
        </div>

        <span className="text-xs font-semibold capitalize tracking-wide">
          {transcriptText ? (
            <span className="truncate max-w-[100px]">{transcriptText}</span>
          ) : (
            voiceStatus
          )}
        </span>
      </div>

      {/* Trailing Sound Bar or Dismiss */}
      <div className="flex items-center gap-1.5">
        {!reducedMotion && isCapturing && (
          <div className="flex items-center gap-0.5 h-3">
            <span className="w-0.5 h-3 bg-emerald-500/80 rounded-full animate-pulse" />
            <span className="w-0.5 h-2 bg-emerald-500/60 rounded-full animate-pulse delay-75" />
            <span className="w-0.5 h-3 bg-emerald-500/80 rounded-full animate-pulse delay-150" />
          </div>
        )}

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="p-1 rounded-full text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] transition-colors"
            aria-label="Dismiss Wake Indicator"
          >
            <Icon name="chrome.x" size={12} />
          </button>
        )}
      </div>
    </div>
  );
};
