/**
 * Zavorth Deterministic & Indeterminate Progress Meter.
 * Accessible progress bar with animated tracks and token-driven fills.
 */

import * as React from 'react'

import { cn } from '@/lib/utils'

const PROGRESS_HEIGHTS = {
  sm: 'h-1',
  default: 'h-1.5',
  lg: 'h-2'
} as const

export interface ProgressProps extends Omit<React.ComponentPropsWithoutRef<'div'>, 'children'> {
  value?: number
  indeterminate?: boolean
  animated?: boolean
  destructive?: boolean
  size?: keyof typeof PROGRESS_HEIGHTS
  fillClassName?: string
  fillStyle?: React.CSSProperties
  children?: React.ReactNode
}

export function Progress({
  value = 0,
  indeterminate = false,
  animated = false,
  destructive = false,
  size = 'default',
  className,
  fillClassName,
  fillStyle,
  children,
  ...props
}: ProgressProps): React.JSX.Element {
  const percentage = Math.round(Math.min(1, Math.max(0, value)) * 100)
  const trackFillColor = destructive ? 'bg-destructive' : 'bg-primary'

  return (
    <div
      role="progressbar"
      data-slot="progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : percentage}
      className={cn('relative w-full overflow-hidden rounded-full bg-muted', PROGRESS_HEIGHTS[size], className)}
      {...props}
    >
      {children}
      {indeterminate && animated ? (
        <div className={cn('progress-slide absolute inset-y-0 rounded-full', trackFillColor, fillClassName)} />
      ) : (
        <div
          className={cn(
            'relative h-full rounded-full transition-[width] duration-300 ease-out',
            trackFillColor,
            indeterminate && 'w-1/3 animate-pulse',
            fillClassName
          )}
          style={indeterminate ? fillStyle : { width: `${percentage}%`, ...fillStyle }}
        />
      )}
    </div>
  )
}
