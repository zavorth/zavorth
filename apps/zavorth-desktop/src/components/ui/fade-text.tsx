/**
 * Zavorth Gradient Fade Text Component.
 * Mask-based linear text fade-out for single-line overflowing labels.
 */

import type { ComponentProps, CSSProperties } from 'react'
import * as React from 'react'
import { memo, useCallback, useRef, useState } from 'react'

import { useResizeObserver } from '@/hooks/use-resize-observer'
import { cn } from '@/lib/utils'

export interface FadeTextProps extends Omit<ComponentProps<'span'>, 'children'> {
  children: React.ReactNode
  fadeWidth?: string
}

function FadeTextRenderer({
  children,
  className,
  fadeWidth = '3rem',
  style,
  ...restProps
}: FadeTextProps): React.JSX.Element {
  const containerRef = useRef<HTMLSpanElement>(null)
  const [hasOverflow, setHasOverflow] = useState(false)

  const handleResize = useCallback((entries: readonly ResizeObserverEntry[]): void => {
    const element = containerRef.current
    if (!element) return

    const clientWidth =
      entries.find(entry => entry.target === element)?.contentRect?.width ?? element.clientWidth
    setHasOverflow(element.scrollWidth - clientWidth > 1)
  }, [])

  useResizeObserver(handleResize, containerRef)

  const computedMaskStyle: CSSProperties = hasOverflow
    ? {
        maskImage: `linear-gradient(to right, black calc(100% - ${fadeWidth}), transparent)`,
        WebkitMaskImage: `linear-gradient(to right, black calc(100% - ${fadeWidth}), transparent)`,
        ...style
      }
    : (style ?? {})

  return (
    <span
      ref={containerRef}
      data-slot="fade-text"
      className={cn('block min-w-0 max-w-full overflow-hidden whitespace-nowrap', className)}
      style={computedMaskStyle}
      {...restProps}
    >
      {children}
    </span>
  )
}

function areStylesIdentical(first?: CSSProperties, second?: CSSProperties): boolean {
  if (first === second) return true
  if (!first || !second) return false

  const keysA = Object.keys(first) as (keyof CSSProperties)[]
  const keysB = Object.keys(second) as (keyof CSSProperties)[]
  if (keysA.length !== keysB.length) return false

  for (const prop of keysA) {
    if (first[prop] !== second[prop]) return false
  }
  return true
}

export const FadeText = memo(FadeTextRenderer, (prevProps, nextProps) => {
  if (prevProps.className !== nextProps.className) return false
  if (prevProps.fadeWidth !== nextProps.fadeWidth) return false
  if (!areStylesIdentical(prevProps.style, nextProps.style)) return false
  return prevProps.children === nextProps.children
})
