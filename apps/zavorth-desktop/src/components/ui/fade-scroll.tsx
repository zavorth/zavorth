import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from 'react'

import { useResizeObserver } from '@/hooks/use-resize-observer'
import { cn } from '@/lib/utils'

const FADE_DISTANCE = '1.25rem'

export interface FadeEdges {
  above: boolean
  below: boolean
}

export function edgeMask({ above, below }: FadeEdges): string | undefined {
  if (!above && !below) {
    return undefined
  }

  const topStop = above ? `transparent, black ${FADE_DISTANCE}` : 'black'
  const bottomStop = below ? `black calc(100% - ${FADE_DISTANCE}), transparent` : 'black'

  return `linear-gradient(to bottom, ${topStop}, ${bottomStop})`
}

export function scrollEdges(el: Pick<HTMLElement, 'clientHeight' | 'scrollHeight' | 'scrollTop'>): FadeEdges {
  return {
    above: el.scrollTop > 1,
    below: el.scrollTop + el.clientHeight < el.scrollHeight - 1
  }
}

export function FadeScroll({
  children,
  className,
  deps,
  maxHeight = '9rem'
}: {
  children: ReactNode
  className?: string
  deps?: unknown
  maxHeight?: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [activeEdges, setActiveEdges] = useState<FadeEdges>({ above: false, below: false })

  const measureScrollBoundaries = useCallback(() => {
    const el = containerRef.current
    if (!el) {
      return
    }

    const calculatedEdges = scrollEdges(el)
    setActiveEdges(prev =>
      prev.above === calculatedEdges.above && prev.below === calculatedEdges.below ? prev : calculatedEdges
    )
  }, [])

  useLayoutEffect(() => {
    if (deps !== undefined && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight
    }
    measureScrollBoundaries()
  }, [deps, measureScrollBoundaries])

  useResizeObserver(measureScrollBoundaries, containerRef)

  const computedMask = edgeMask(activeEdges)

  return (
    <div
      className={cn('overflow-y-auto overscroll-contain', className)}
      onScroll={measureScrollBoundaries}
      ref={containerRef}
      style={computedMask ? { maskImage: computedMask, maxHeight, WebkitMaskImage: computedMask } : { maxHeight }}
    >
      {children}
    </div>
  )
}
