import type { ComponentProps, CSSProperties } from 'react'
import { memo, useCallback, useRef, useState } from 'react'

import { useResizeObserver } from '@/hooks/use-resize-observer'
import { cn } from '@/lib/utils'

export interface FadeTextProps extends Omit<ComponentProps<'span'>, 'children'> {
  children: React.ReactNode
  fadeWidth?: string
}

function FadeTextImpl({ children, className, fadeWidth = '3rem', style, ...rest }: FadeTextProps) {
  const spanRef = useRef<HTMLSpanElement>(null)
  const [hasOverflow, setHasOverflow] = useState(false)

  const checkOverflow = useCallback((entries: readonly ResizeObserverEntry[]) => {
    const el = spanRef.current
    if (!el) {
      return
    }

    const matchedEntry = entries.find(entry => entry.target === el)
    const clientWidth = matchedEntry?.contentRect?.width ?? el.clientWidth
    setHasOverflow(el.scrollWidth - clientWidth > 1)
  }, [])

  useResizeObserver(checkOverflow, spanRef)

  const maskStyle: CSSProperties = hasOverflow
    ? {
        WebkitMaskImage: `linear-gradient(to right, black calc(100% - ${fadeWidth}), transparent)`,
        maskImage: `linear-gradient(to right, black calc(100% - ${fadeWidth}), transparent)`,
        ...style
      }
    : (style ?? {})

  return (
    <span
      {...rest}
      className={cn('block min-w-0 max-w-full overflow-hidden whitespace-nowrap', className)}
      ref={spanRef}
      style={maskStyle}
    >
      {children}
    </span>
  )
}

function areStylesIdentical(first?: CSSProperties, second?: CSSProperties): boolean {
  if (first === second) {
    return true
  }
  if (!first || !second) {
    return false
  }

  const keysA = Object.keys(first) as Array<keyof CSSProperties>
  const keysB = Object.keys(second) as Array<keyof CSSProperties>

  if (keysA.length !== keysB.length) {
    return false
  }

  for (const k of keysA) {
    if (first[k] !== second[k]) {
      return false
    }
  }

  return true
}

export const FadeText = memo(FadeTextImpl, (prev, next) => {
  if (prev.className !== next.className) {
    return false
  }
  if (prev.fadeWidth !== next.fadeWidth) {
    return false
  }
  if (!areStylesIdentical(prev.style, next.style)) {
    return false
  }
  return prev.children === next.children
})
