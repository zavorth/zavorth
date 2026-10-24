import { useEffect, useRef } from 'react'

import { CodeCardBody } from '@/components/chat/code-card'
import { CopyButton } from '@/components/ui/copy-button'
import { cn } from '@/lib/utils'

export interface LogTailProps {
  className?: string
  emptyLabel: string
  lines: null | string[]
}

export function LogTail({ className, emptyLabel, lines }: LogTailProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const isStickToBottomRef = useRef(true)

  useEffect(() => {
    const el = containerRef.current
    if (el && isStickToBottomRef.current) {
      el.scrollTop = el.scrollHeight
    }
  }, [lines])

  return (
    <div className={cn('group/logs relative h-full min-h-0', className)}>
      <CopyButton
        appearance="inline"
        className="absolute right-2.5 top-1.5 z-10 h-5 gap-0 rounded-md px-1 opacity-5 transition-opacity group-hover/logs:opacity-100 hover:opacity-100 focus-visible:opacity-100"
        iconClassName="size-3"
        showLabel={false}
        text={() => (lines ?? []).join('\n')}
      />
      <div
        className="h-full min-h-0 overflow-y-auto [scrollbar-gutter:stable]"
        data-selectable-text="true"
        onScroll={event => {
          const el = event.currentTarget
          isStickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        }}
        ref={containerRef}
      >
        {lines === null || lines.length === 0 ? (
          <p className="px-2 py-1.5 font-mono text-[0.7rem] leading-relaxed text-muted-foreground/50">
            {lines === null ? '…' : emptyLabel}
          </p>
        ) : (
          <CodeCardBody>
            <pre className="whitespace-pre-wrap break-words">
              {lines.map((line, index) => (
                <span className={cn('block', line.startsWith('=====') && 'mt-1 text-(--ui-text-tertiary)')} key={index}>
                  {line}
                </span>
              ))}
            </pre>
          </CodeCardBody>
        )}
      </div>
    </div>
  )
}
