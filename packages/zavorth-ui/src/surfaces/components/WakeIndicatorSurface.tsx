import React, { useEffect } from 'react';
import { useTranslator } from '../../i18n/react';
import type { MessageKey } from '../../i18n/catalog';
import { WAKE_INDICATOR_GEOMETRY } from '../geometry/WakeIndicatorGeometry';
import type { FloatingSurfaceState } from '../types';

export type WakeIndicatorVoiceStatus =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'detected';

const VOICE_STATUS_KEYS: Readonly<Record<WakeIndicatorVoiceStatus, MessageKey>> = {
  idle: 'wakeIndicator.idle',
  listening: 'wakeIndicator.listening',
  thinking: 'island.mood.thinking',
  speaking: 'wakeIndicator.speaking',
  detected: 'wakeIndicator.detected',
};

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
  const t = useTranslator();

  useEffect(() => {
    if (state === 'hidden' || !onDismiss) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onDismiss, state]);

  if (state === 'hidden') {
    return null;
  }

  const accessibleLabel = transcriptText ? transcriptText : t(VOICE_STATUS_KEYS[voiceStatus]);
  const isBreathing = !reducedMotion && (voiceStatus === 'detected' || voiceStatus === 'listening');

  return (
    <div
      data-testid="floating-surface-wake-indicator"
      data-surface-state={state}
      data-voice-status={voiceStatus}
      role="status"
      aria-label={accessibleLabel}
      style={{
        width: `${WAKE_INDICATOR_GEOMETRY.width}px`,
        height: `${WAKE_INDICATOR_GEOMETRY.height}px`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
      }}
      className={`relative mx-auto select-none ${className}`}
    >
      <div
        aria-hidden="true"
        className={`zv-wake-led-pill ${isBreathing ? 'is-breathing' : 'is-capturing'}`}
        style={{
          transition: reducedMotion ? 'none' : 'opacity 320ms cubic-bezier(0.16, 1, 0.3, 1), transform 320ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />
      <span className="zv-surface-sr-only">{accessibleLabel}</span>
    </div>
  );
};
