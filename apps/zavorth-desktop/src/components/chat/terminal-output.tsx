import { useCallback, useEffect, useRef, type ReactElement } from 'react'
import { useResizeObserver } from '@/hooks/use-resize-observer'
import { cn } from '@/lib/utils'

export interface TerminalOutputProps {
  className?: string
  text: string
}

const BOTTOM_SCROLL_THRESHOLD = 24

export function TerminalOutput({ className, text }: TerminalOutputProps): ReactElement {
  const containerRef = useRef<HTMLDivElement>(null)
  const isInitialJumpCompleted = useRef(false)

  const scrollToBottom = useCallback(() => {
    const element = containerRef.current
    if (element && !isInitialJumpCompleted.current) {
      isInitialJumpCompleted.current = true
      element.scrollTop = element.scrollHeight
    }
  }, [])

  useResizeObserver(scrollToBottom, containerRef)

  useEffect(() => {
    const element = containerRef.current
    if (
      element &&
      element.scrollHeight - element.scrollTop - element.clientHeight < BOTTOM_SCROLL_THRESHOLD
    ) {
      element.scrollTop = element.scrollHeight
    }
  }, [text])

  return (
    <div
      className={cn('max-h-16 overflow-auto overscroll-x-contain overscroll-y-auto', className)}
      data-selectable-text="true"
      ref={containerRef}
    >
      <pre className="w-max min-w-full font-mono text-[0.5625rem] leading-[0.85rem] whitespace-pre text-muted-foreground/70">
        {text}
      </pre>
    </div>
  )
}
