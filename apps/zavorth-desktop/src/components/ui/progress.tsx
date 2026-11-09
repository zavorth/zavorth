import * as React from 'react'

import { cn } from '@/lib/utils'

const TRACK_HEIGHT = {
  default: 'h-1.5',
  lg: 'h-2',
  sm: 'h-1'
} as const

export interface ProgressProps extends Omit<React.ComponentProps<'div'>, 'children'> {
  animated?: boolean
  children?: React.ReactNode
  destructive?: boolean
  fillClassName?: string
  fillStyle?: React.CSSProperties
  indeterminate?: boolean
  size?: keyof typeof TRACK_HEIGHT
  value?: number
}

export function Progress({
  animated = false,
  children,
  className,
  destructive = false,
  fillClassName,
  fillStyle,
  indeterminate = false,
  size = 'default',
  value = 0,
  ...props
}: ProgressProps) {
  const percentage = Math.round(Math.min(1, Math.max(0, value)) * 100)
  const fillColor = destructive ? 'bg-destructive' : 'bg-primary'

  return (
    <div
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={indeterminate ? undefined : percentage}
      className={cn(
        'relative w-full overflow-hidden rounded-full bg-white/10 backdrop-blur-sm border border-white/5 shadow-inner',
        TRACK_HEIGHT[size],
        className
      )}
      data-slot="progress"
      role="progressbar"
      {...props}
    >
      {children}
      {indeterminate && animated ? (
        <div className={cn('progress-slide absolute inset-y-0 rounded-full shadow-sm', fillColor, fillClassName)} />
      ) : (
        <div
          className={cn(
            'relative h-full rounded-full transition-[width] duration-300 ease-out shadow-sm',
            fillColor,
            indeterminate && 'w-1/3 animate-pulse',
            fillClassName
          )}
          style={indeterminate ? fillStyle : { width: `${percentage}%`, ...fillStyle }}
        />
      )}
    </div>
  )
}
