import { motion, useSpring, useTransform } from 'motion/react'
import { useEffect } from 'react'

import { cn } from '@/lib/utils'

const SPRING_PHYSICS = { damping: 30, mass: 0.5, stiffness: 320 } as const

export function AnimatedInt({ value }: { value: number }) {
  const springValue = useSpring(value, SPRING_PHYSICS)
  const displayString = useTransform(springValue, latest => Math.round(latest).toString())

  useEffect(() => {
    springValue.set(value)
  }, [value, springValue])

  return <motion.span>{displayString}</motion.span>
}

export interface DiffCountProps {
  added: number
  className?: string
  removed: number
}

export function DiffCount({ added, className, removed }: DiffCountProps) {
  if (!added && !removed) {
    return null
  }

  return (
    <span className={cn('flex shrink-0 items-center gap-1.5 tabular-nums font-mono text-xs', className)}>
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
