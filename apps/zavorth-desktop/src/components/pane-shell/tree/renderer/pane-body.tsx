import { type ReactNode, useCallback, useRef, useState } from 'react'

import { useResizeObserver } from '@/hooks/use-resize-observer'

interface PaneBodyProps {
  hidden: boolean
  children: ReactNode
}

export function PaneBody({ hidden, children }: PaneBodyProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [cachedDimensions, setCachedDimensions] = useState<{ width: number; height: number }>()

  const handleResize = useCallback(
    (entries: readonly ResizeObserverEntry[]) => {
      const contentBox = entries[0]?.contentRect

      if (!hidden && contentBox && contentBox.width > 0 && contentBox.height > 0) {
        setCachedDimensions(prev =>
          prev?.width === contentBox.width && prev.height === contentBox.height
            ? prev
            : { width: contentBox.width, height: contentBox.height }
        )
      }
    },
    [hidden]
  )

  useResizeObserver(handleResize, containerRef)

  return (
    <div
      className="relative min-h-0 min-w-0 flex-1 overflow-hidden"
      ref={containerRef}
      style={
        hidden
          ? {
              position: 'absolute',
              visibility: 'hidden',
              pointerEvents: 'none',
              ...cachedDimensions
            }
          : undefined
      }
    >
      {children}
    </div>
  )
}
