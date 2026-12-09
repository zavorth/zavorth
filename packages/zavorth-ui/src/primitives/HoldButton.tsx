import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface HoldButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  /** Hold duration in milliseconds required before `onConfirm` fires. */
  readonly holdDurationMs?: number | undefined;
  /** Fired once the pointer or keyboard key is held for `holdDurationMs`. */
  readonly onConfirm: () => void;
  /** Visual emphasis tone. */
  readonly tone?: 'danger' | 'neutral' | undefined;
  /** Label shown while the user is actively holding. */
  readonly holdingLabel?: string | undefined;
}

const DEFAULT_HOLD_DURATION_MS = 850;
const TICK_INTERVAL_MS = 16;

/**
 * Tactile hold-to-confirm button for sensitive or destructive actions.
 * Supports pointer hold and Space/Enter keyboard hold with a single-fire guard.
 */
export const HoldButton: React.FC<HoldButtonProps> = ({
  holdDurationMs = DEFAULT_HOLD_DURATION_MS,
  onConfirm,
  tone = 'danger',
  holdingLabel,
  disabled = false,
  className = '',
  children,
  ...rest
}) => {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const confirmedRef = useRef<boolean>(false);

  const stopHold = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setHolding(false);
    setProgress(0);
  }, []);

  useEffect(() => stopHold, [stopHold]);

  const startHold = useCallback(() => {
    if (disabled || timerRef.current !== null) return;
    confirmedRef.current = false;
    startTimeRef.current = performance.now();
    setHolding(true);
    setProgress(0.04);

    const safeDuration = Math.max(150, holdDurationMs);
    timerRef.current = setInterval(() => {
      const elapsed = performance.now() - startTimeRef.current;
      const ratio = Math.min(1, elapsed / safeDuration);
      setProgress(ratio);
      if (ratio >= 1 && !confirmedRef.current) {
        confirmedRef.current = true;
        stopHold();
        onConfirm();
      }
    }, TICK_INTERVAL_MS);
  }, [disabled, holdDurationMs, onConfirm, stopHold]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
      event.preventDefault();
      startHold();
    }
  };

  const handleKeyUp = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      stopHold();
    }
  };

  const toneClasses =
    tone === 'danger'
      ? 'border-zv-line-danger text-zv-danger bg-zv-danger-soft/40 hover:bg-zv-danger-soft/70'
      : 'border-zv-line text-zv-primary bg-zv-raised/70 hover:bg-zv-hover';

  const fillClass = tone === 'danger' ? 'bg-zv-danger/25' : 'bg-zv-accent/20';

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        startHold();
      }}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onBlur={stopHold}
      aria-busy={holding || undefined}
      className={`relative overflow-hidden inline-flex items-center justify-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium select-none transition-transform active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${toneClasses} ${className}`}
      {...rest}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-75 ${fillClass}`}
        style={{ width: `${Math.round(progress * 100)}%` }}
      />
      <span className="relative z-10 whitespace-nowrap">
        {holding && holdingLabel ? holdingLabel : children}
      </span>
    </button>
  );
};
