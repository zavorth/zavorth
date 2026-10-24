'use client'

import { type ReactNode, useCallback, useRef, useState } from 'react'

import { useResizeObserver } from '@/hooks/use-resize-observer'
import { ChevronDown } from '@/lib/icons'
import { cn } from '@/lib/utils'

export interface ExpandableBlockProps {
  children: ReactNode
  className?: string
}

export function ExpandableBlock({ children, className }: ExpandableBlockProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [isExpanded, setIsExpanded] = useState(false)
  const [hasOverflow, setHasOverflow] = useState(false)

  const handleResize = useCallback(() => {
    const el = containerRef.current
    if (el) {
      setHasOverflow(el.scrollHeight > 121)
    }
  }, [])

  useResizeObserver(handleResize, containerRef)

  return (
    <div className="relative">
      <div
        className={cn(
          'scrollbar-overlay overflow-y-auto overflow-x-auto',
          isExpanded ? 'max-h-[40dvh]' : 'max-h-[7.5rem]',
          className
        )}
        ref={containerRef}
      >
        {children}
      </div>
      {hasOverflow && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-7 justify-end bg-linear-to-t from-[var(--expandable-fade-from,var(--ui-chat-surface-background))] to-transparent">
          <button
            aria-expanded={isExpanded}
            aria-label={isExpanded ? 'Collapse' : 'Expand'}
            className="pointer-events-auto flex h-7 w-9 cursor-pointer items-end justify-center pb-1 text-muted-foreground/70 transition-colors hover:text-foreground"
            onClick={() => setIsExpanded(prev => !prev)}
            type="button"
          >
            <ChevronDown className={cn('size-3.5 transition-transform', isExpanded && 'rotate-180')} />
          </button>
        </div>
      )}
    </div>
  )
}
