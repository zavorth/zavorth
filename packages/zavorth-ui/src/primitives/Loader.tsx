import type { HTMLAttributes, ReactElement } from 'react';
import { useTranslator } from '../i18n';
import { prefersReducedMotion } from '../motion';
import { cx } from '../utils/cx';

export type LoaderSize = 'sm' | 'md' | 'lg';

export const LOADER_TYPES = [
  'quantum',
  'orbital',
  'telemetry',
  'pulse',
  'original-thinking',
  'thinking-five',
  'thinking-nine',
  'rose-orbit',
  'rose-curve',
  'rose-two',
  'rose-three',
  'rose-four',
  'lissajous-drift',
  'lemniscate-bloom',
  'hypotrochoid-loop',
  'three-petal-spiral',
  'four-petal-spiral',
  'five-petal-spiral',
  'six-petal-spiral',
  'butterfly-phase',
  'cardioid-glow',
  'cardioid-heart',
  'heart-wave',
  'spiral-search',
  'fourier-flow',
] as const;

export type LoaderType = (typeof LOADER_TYPES)[number];

export interface LoaderProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'className'> {
  /** Accessible text describing the loading operation. */
  readonly label?: string;
  /** Size variant of the indicator. Defaults to 'md'. */
  readonly size?: LoaderSize;
  /** Legacy geometry type identifier. Defaults to 'quantum'. */
  readonly type?: LoaderType;
  /** Multiplier for SVG stroke weights. Defaults to 1. */
  readonly strokeScale?: number;
  /** Preserved geometry parameter from legacy. */
  readonly pathSteps?: number;
}

/**
 * High-performance SVG orbital loading indicator conforming to design system tokens.
 *
 * Provides `role="status"` and accessible labeling with reduced-motion static compliance.
 * Does not accept className.
 */
export function Loader({
  label,
  size = 'md',
  type = 'quantum',
  strokeScale = 1,
  pathSteps: _pathSteps,
  role = 'status',
  'aria-label': explicitAriaLabel,
  ...rest
}: LoaderProps): ReactElement {
  const t = useTranslator();
  const effectiveLabel = explicitAriaLabel ?? label ?? t('status.loading');
  const isReducedMotion = prefersReducedMotion();
  const isPulseOnly = type === 'pulse';

  return (
    <div
      role={role}
      aria-label={effectiveLabel}
      className={cx(
        'zv-loader',
        `zv-loader--${size}`,
        isReducedMotion && 'zv-loader--reduced-motion'
      )}
      {...rest}
    >
      <svg
        aria-hidden="true"
        className="zv-loader__svg"
        fill="none"
        viewBox="0 0 100 100"
      >
        <defs>
          <linearGradient id="zv-loader-grad-a" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.9" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="zv-loader-grad-b" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.8" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.15" />
          </linearGradient>
        </defs>

        {/* Outer subtle guide ring */}
        <circle
          cx="50"
          cy="50"
          r="42"
          stroke="currentColor"
          strokeWidth={1.5 * strokeScale}
          strokeOpacity="0.15"
          strokeDasharray="4 8"
        />

        {/* 4 Cardinal telemetry markers */}
        <line x1="50" y1="4" x2="50" y2="10" stroke="currentColor" strokeWidth={2 * strokeScale} strokeOpacity="0.4" strokeLinecap="round" />
        <line x1="50" y1="90" x2="50" y2="96" stroke="currentColor" strokeWidth={2 * strokeScale} strokeOpacity="0.4" strokeLinecap="round" />
        <line x1="4" y1="50" x2="10" y2="50" stroke="currentColor" strokeWidth={2 * strokeScale} strokeOpacity="0.4" strokeLinecap="round" />
        <line x1="90" y1="50" x2="96" y2="50" stroke="currentColor" strokeWidth={2 * strokeScale} strokeOpacity="0.4" strokeLinecap="round" />

        {/* Outer Orbital Ring */}
        {!isPulseOnly && (
          <circle
            cx="50"
            cy="50"
            r="38"
            stroke="url(#zv-loader-grad-a)"
            strokeWidth={3 * strokeScale}
            strokeLinecap="round"
            strokeDasharray="90 150"
            className="zv-loader__outer-orbit"
          />
        )}

        {/* Inner Counter-Orbital Ring */}
        {!isPulseOnly && (
          <circle
            cx="50"
            cy="50"
            r="26"
            stroke="url(#zv-loader-grad-b)"
            strokeWidth={2.5 * strokeScale}
            strokeLinecap="round"
            strokeDasharray="60 100"
            className="zv-loader__inner-orbit"
          />
        )}

        {/* Central Core */}
        <g className="zv-loader__core">
          <rect
            x="44"
            y="44"
            width="12"
            height="12"
            rx="2"
            fill="currentColor"
            transform="rotate(45 50 50)"
          />
          <circle
            cx="50"
            cy="50"
            r={2.5 * strokeScale}
            fill="var(--zv-alias-surface-overlay)"
          />
        </g>
      </svg>
    </div>
  );
}
