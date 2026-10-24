import { useCallback, useMemo, useRef } from 'react'

import { cn } from '@/lib/utils'
import { DiffEngine } from '@/domain/workbench/diff/DiffEngine'
import type { DiffHunk } from '@/domain/workbench/diff/DiffTypes'

interface DiffSplitViewProps {
  hunks: readonly DiffHunk[]
}

export function DiffSplitView({ hunks }: DiffSplitViewProps) {
  const leftPaneRef = useRef<HTMLDivElement | null>(null)
  const rightPaneRef = useRef<HTMLDivElement | null>(null)
  const isSyncingScroll = useRef(false)

  const engine = useMemo(() => new DiffEngine(), [])
  const rows = useMemo(() => engine.computeSplitRows(hunks), [engine, hunks])

  const handleLeftScroll = useCallback(() => {
    if (isSyncingScroll.current) return
    isSyncingScroll.current = true
    if (leftPaneRef.current && rightPaneRef.current) {
      rightPaneRef.current.scrollTop = leftPaneRef.current.scrollTop
      rightPaneRef.current.scrollLeft = leftPaneRef.current.scrollLeft
    }
    requestAnimationFrame(() => {
      isSyncingScroll.current = false
    })
  }, [])

  const handleRightScroll = useCallback(() => {
    if (isSyncingScroll.current) return
    isSyncingScroll.current = true
    if (leftPaneRef.current && rightPaneRef.current) {
      leftPaneRef.current.scrollTop = rightPaneRef.current.scrollTop
      leftPaneRef.current.scrollLeft = rightPaneRef.current.scrollLeft
    }
    requestAnimationFrame(() => {
      isSyncingScroll.current = false
    })
  }, [])

  if (hunks.length === 0) {
    return (
      <div className="flex h-full w-full items-center justify-center p-8 text-center select-none text-zinc-500">
        <p className="text-xs">No differences found between original and working copy.</p>
      </div>
    )
  }

  return (
    <div className="relative flex h-full w-full min-h-0 flex-col overflow-hidden bg-zinc-950/90 font-mono text-xs">
      <div className="grid h-7 shrink-0 grid-cols-2 border-b border-white/5 bg-zinc-900/75 text-[0.6875rem] text-zinc-400 backdrop-blur-md">
        <div className="flex items-center px-4 font-semibold text-zinc-400 border-r border-white/5">
          Original
        </div>
        <div className="flex items-center px-4 font-semibold text-emerald-400">
          Modified Working Copy
        </div>
      </div>

      <div className="grid flex-1 min-h-0 grid-cols-2 divide-x divide-white/5 overflow-hidden">
        <div
          className="h-full min-h-0 overflow-auto select-text"
          onScroll={handleLeftScroll}
          ref={leftPaneRef}
        >
          {rows.map((row, idx) => {
            const oldLine = row.oldLine
            const isDeletion = oldLine?.kind === 'deletion'

            return (
              <div
                className={cn(
                  'flex min-h-5.5 items-stretch transition-colors',
                  isDeletion
                    ? 'bg-rose-500/10 text-rose-300 border-l-2 border-rose-400'
                    : oldLine
                      ? 'text-zinc-300 hover:bg-white/5 border-l-2 border-transparent'
                      : 'bg-zinc-900/30 text-zinc-600 border-l-2 border-transparent'
                )}
                key={`left-row-${idx}`}
              >
                <div className="flex w-10 shrink-0 select-none items-center justify-end pr-2 border-r border-white/5 text-[0.625rem] text-zinc-600 font-mono">
                  {oldLine?.oldLineNumber ?? ''}
                </div>

                <div className="flex w-5 shrink-0 select-none items-center justify-center font-bold text-xs text-rose-400">
                  {isDeletion ? '-' : ''}
                </div>

                <pre className="flex-1 overflow-x-auto py-0.5 pr-2 font-mono text-[0.6875rem] leading-relaxed whitespace-pre">
                  {oldLine?.text ?? ''}
                </pre>
              </div>
            )
          })}
        </div>

        <div
          className="h-full min-h-0 overflow-auto select-text"
          onScroll={handleRightScroll}
          ref={rightPaneRef}
        >
          {rows.map((row, idx) => {
            const newLine = row.newLine
            const isAddition = newLine?.kind === 'addition'

            return (
              <div
                className={cn(
                  'flex min-h-5.5 items-stretch transition-colors',
                  isAddition
                    ? 'bg-emerald-500/10 text-emerald-200 border-l-2 border-emerald-400'
                    : newLine
                      ? 'text-zinc-300 hover:bg-white/5 border-l-2 border-transparent'
                      : 'bg-zinc-900/30 text-zinc-600 border-l-2 border-transparent'
                )}
                key={`right-row-${idx}`}
              >
                <div className="flex w-10 shrink-0 select-none items-center justify-end pr-2 border-r border-white/5 text-[0.625rem] text-zinc-600 font-mono">
                  {newLine?.newLineNumber ?? ''}
                </div>

                <div className="flex w-5 shrink-0 select-none items-center justify-center font-bold text-xs text-emerald-400">
                  {isAddition ? '+' : ''}
                </div>

                <pre className="flex-1 overflow-x-auto py-0.5 pr-2 font-mono text-[0.6875rem] leading-relaxed whitespace-pre">
                  {newLine?.text ?? ''}
                </pre>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
