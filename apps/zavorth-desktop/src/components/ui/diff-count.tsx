/**
 * Zavorth Line Change Diff Counter.
 * Spring-animated visual token for added/removed line counts.
 */

import { motion, useSpring, useTransform } from 'motion/react'
import * as React from 'react'
import { useEffect } from 'react'

import { cn } from '@/lib/utils'

const SPRING_PHYSICS = { stiffness: 320, damping: 30, mass: 0.5 } as const

export function AnimatedInt({ value }: { value: number }): React.JSX.Element {
  const animatedSpring = useSpring(value, SPRING_PHYSICS)
  const renderedString = useTransform(animatedSpring, current => Math.round(current).toString())

  useEffect(() => {
    animatedSpring.set(value)
  }, [value, animatedSpring])

  return <motion.span>{renderedString}</motion.span>
}

export interface DiffCountProps {
  added: number
  removed: number
  className?: string
}

export function DiffCount({ added, removed, className }: DiffCountProps): React.JSX.Element | null {
  if (!added && !removed) {
    return null
  }

  return (
    <span data-slot="diff-count" className={cn('flex shrink-0 items-center gap-1 tabular-nums', className)}>
      {added > 0 && (
        <span className="text-(--ui-green)">
          +<AnimatedInt value={added} />
        </span>
      )}
      {removed > 0 && (
        <span className="text-(--ui-red)">
          −<AnimatedInt value={removed} />
        </span>
      )}
    </span>
  )
}
