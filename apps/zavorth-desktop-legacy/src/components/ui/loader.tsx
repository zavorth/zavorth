import { type ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const LOADER_TYPES = [
  'quantum',
  'orbital',
  'telemetry',
  'pulse',
  // Backwards compatibility aliases mapped to sovereign telemetry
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
  'fourier-flow'
] as const

export type LoaderType = (typeof LOADER_TYPES)[number]

export interface LoaderProps extends Omit<ComponentProps<'div'>, 'children'> {
  label?: string
  pathSteps?: number
  strokeScale?: number
  type?: LoaderType
}

/**
 * Sovereign Zavorth Quantum Telemetry Loader
 * High-performance, GPU-accelerated SVG orbital indicator.
 */
export function Loader({
  className,
  label = 'Loading',
  role = 'status',
  type = 'quantum',
  strokeScale = 1,
  pathSteps: _pathSteps,
  ...props
}: LoaderProps) {
  const isPulseOnly = type === 'pulse'

  return (
    <div
      {...props}
      aria-label={props['aria-label'] ?? label}
      className={cn('inline-grid size-10 place-items-center text-(--ui-green)', className)}
      role={role}
    >
      <svg
        aria-hidden="true"
        className="size-full overflow-visible"
        fill="none"
        viewBox="0 0 100 100"
      >
        <defs>
          <linearGradient id="zavorth-telemetry-grad-a" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.9" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="zavorth-telemetry-grad-b" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.8" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.15" />
          </linearGradient>
          <filter id="zavorth-core-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Outer subtle guide ring */}
        <circle
          cx="50"
          cy="50"
          r="42"
          stroke="currentColor"
          strokeWidth={1.5 * strokeScale}
          strokeOpacity="0.12"
          strokeDasharray="4 8"
        />

        {/* 4 Cardinal telemetry markers */}
        <line x1="50" y1="4" x2="50" y2="10" stroke="currentColor" strokeWidth={2 * strokeScale} strokeOpacity="0.4" strokeLinecap="round" />
        <line x1="50" y1="90" x2="50" y2="96" stroke="currentColor" strokeWidth={2 * strokeScale} strokeOpacity="0.4" strokeLinecap="round" />
        <line x1="4" y1="50" x2="10" y2="50" stroke="currentColor" strokeWidth={2 * strokeScale} strokeOpacity="0.4" strokeLinecap="round" />
        <line x1="90" y1="50" x2="96" y2="50" stroke="currentColor" strokeWidth={2 * strokeScale} strokeOpacity="0.4" strokeLinecap="round" />

        {/* Outer Orbital Ring (clockwise) */}
        {!isPulseOnly && (
          <circle
            cx="50"
            cy="50"
            r="38"
            stroke="url(#zavorth-telemetry-grad-a)"
            strokeWidth={3 * strokeScale}
            strokeLinecap="round"
            strokeDasharray="90 150"
            className="animate-spin origin-center"
            style={{ animationDuration: '3s', animationTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)' }}
          />
        )}

        {/* Inner Counter-Orbital Ring (counter-clockwise) */}
        {!isPulseOnly && (
          <circle
            cx="50"
            cy="50"
            r="26"
            stroke="url(#zavorth-telemetry-grad-b)"
            strokeWidth={2.5 * strokeScale}
            strokeLinecap="round"
            strokeDasharray="60 100"
            className="origin-center"
            style={{
              animation: 'spin 2.2s cubic-bezier(0.4, 0, 0.2, 1) infinite reverse'
            }}
          />
        )}

        {/* Telemetry Orbit Nodes */}
        {!isPulseOnly && (
          <g
            className="origin-center"
            style={{ animation: 'spin 6s linear infinite' }}
          >
            <circle cx="50" cy="12" r={2.5 * strokeScale} fill="currentColor" opacity="0.9" />
            <circle cx="88" cy="50" r={2 * strokeScale} fill="currentColor" opacity="0.6" />
            <circle cx="12" cy="50" r={1.8 * strokeScale} fill="currentColor" opacity="0.5" />
          </g>
        )}

        {/* Central Sovereign Quantum Core */}
        <g filter="url(#zavorth-core-glow)">
          <rect
            x="43"
            y="43"
            width="14"
            height="14"
            rx="3"
            fill="currentColor"
            className="origin-center animate-pulse"
            style={{
              animationDuration: '1.6s',
              transform: 'rotate(45deg)',
              transformOrigin: '50px 50px'
            }}
          />
          <circle
            cx="50"
            cy="50"
            r={3 * strokeScale}
            fill="#ffffff"
            opacity="0.95"
          />
        </g>
      </svg>
    </div>
  )
}
