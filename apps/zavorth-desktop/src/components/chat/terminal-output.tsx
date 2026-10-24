import { useCallback, useEffect, useRef } from 'react'

import { useResizeObserver } from '@/hooks/use-resize-observer'
import { cn } from '@/lib/utils'

export interface TerminalOutputProps {
  className?: string
  text: string
}

const NEAR_BOTTOM_THRESHOLD_PX = 24

export function TerminalOutput({ className, text }: TerminalOutputProps) {
  const terminalRef = useRef<HTMLDivElement>(null)
  const isInitialJumpDoneRef = useRef(false)

  const handleInitialLayout = useCallback(() => {
    const el = terminalRef.current
    if (el && !isInitialJumpDoneRef.current) {
      isInitialJumpDoneRef.current = true
      el.scrollTop = el.scrollHeight
    }
  }, [])

  useResizeObserver(handleInitialLayout, terminalRef)

  useEffect(() => {
    const el = terminalRef.current
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_THRESHOLD_PX) {
      el.scrollTop = el.scrollHeight
    }
  }, [text])

  return (
    <div
      className={cn('max-h-16 overflow-auto overscroll-x-contain overscroll-y-auto', className)}
      data-selectable-text="true"
      ref={terminalRef}
    >
      <pre className="w-max min-w-full font-mono text-[0.5625rem] leading-[0.85rem] whitespace-pre text-muted-foreground/70">
        {text}
      </pre>
    </div>
  )
}
