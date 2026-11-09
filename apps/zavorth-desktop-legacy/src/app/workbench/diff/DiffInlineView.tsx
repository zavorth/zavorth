import { useEffect, useRef } from 'react'

import { cn } from '@/lib/utils'
import type { DiffHunk } from '@/domain/workbench/diff/DiffTypes'

interface DiffInlineViewProps {
  hunks: readonly DiffHunk[]
  activeHunkIndex: number
  onSelectHunk?: (index: number) => void
}

export function DiffInlineView({
  activeHunkIndex,
  hunks,
  onSelectHunk
}: DiffInlineViewProps) {
  const activeHunkRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (activeHunkRef.current) {
      activeHunkRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest'
      })
    }
  }, [activeHunkIndex])

  if (hunks.length === 0) {
    return (
      <div className="flex h-full w-full items-center justify-center p-8 text-center select-none text-(--ui-text-tertiary)">
        <p className="text-xs">No differences found between working version and original.</p>
      </div>
    )
  }

  return (
    <div className="relative flex h-full w-full min-h-0 flex-col overflow-auto bg-(--ui-bg-surface) font-mono text-xs select-text">
      {hunks.map((hunk, hunkIdx) => {
        const isActive = hunkIdx === activeHunkIndex

        return (
          <div
            className={cn(
              'group transition-colors',
              isActive ? 'ring-1 ring-emerald-500/20' : ''
            )}
            key={hunk.id}
            onClick={() => onSelectHunk?.(hunkIdx)}
            ref={isActive ? activeHunkRef : undefined}
          >
            <div className="sticky top-0 z-10 flex h-7 items-center justify-between border-y border-(--ui-border-subtle) bg-(--ui-bg-chrome) px-3 text-[0.6875rem] text-(--ui-text-secondary) backdrop-blur-md">
              <span className="font-semibold text-(--ui-text-primary)">{hunk.header}</span>
              <span className="text-[0.625rem] text-(--ui-text-tertiary) uppercase tracking-wider">
                {hunk.status}
              </span>
            </div>

            <div className="divide-y divide-transparent">
              {hunk.lines.map((line, lineIdx) => {
                const isAddition = line.kind === 'addition'
                const isDeletion = line.kind === 'deletion'

                return (
                  <div
                    className={cn(
                      'flex min-h-5.5 items-stretch transition-colors',
                      isAddition
                        ? 'bg-emerald-500/10 text-emerald-200 border-l-2 border-emerald-400'
                        : isDeletion
                          ? 'bg-rose-500/10 text-rose-300 border-l-2 border-rose-400 opacity-80'
                          : 'text-(--ui-text-primary) hover:bg-(--ui-control-hover-background) border-l-2 border-transparent'
                    )}
                    key={`${hunk.id}-line-${lineIdx}`}
                  >
                    <div className="flex w-12 shrink-0 select-none items-center justify-end pr-2 text-[0.625rem] text-(--ui-text-quaternary) font-mono">
                      {line.oldLineNumber ?? ''}
                    </div>

                    <div className="flex w-12 shrink-0 select-none items-center justify-end pr-2 border-r border-(--ui-border-subtle) text-[0.625rem] text-(--ui-text-quaternary) font-mono">
                      {line.newLineNumber ?? ''}
                    </div>

                    <div className="flex w-6 shrink-0 select-none items-center justify-center font-bold text-xs">
                      {isAddition ? (
                        <span className="text-emerald-400">+</span>
                      ) : isDeletion ? (
                        <span className="text-rose-400">-</span>
                      ) : (
                        <span className="text-(--ui-text-quaternary)"> </span>
                      )}
                    </div>

                    <pre className="flex-1 overflow-x-auto py-0.5 pr-4 font-mono text-[0.6875rem] leading-relaxed whitespace-pre">
                      {line.text}
                    </pre>
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
