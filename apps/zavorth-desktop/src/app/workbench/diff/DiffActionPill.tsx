import {
  Check,
  ChevronDown,
  ChevronUp,
  Columns2,
  FileCode,
  RotateCcw,
  Rows3
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

import type { DiffDisplayMode } from '../types'
import type { DiffSummary } from '@/domain/workbench/diff/DiffTypes'

interface DiffActionPillProps {
  summary: DiffSummary
  activeHunkIndex: number
  totalHunks: number
  displayMode: DiffDisplayMode
  onChangeDisplayMode: (mode: DiffDisplayMode) => void
  onPreviousHunk: () => void
  onNextHunk: () => void
  onAcceptAll: () => void
  onRevertAll: () => void
  onToggleDiff: () => void
}

export function DiffActionPill({
  activeHunkIndex,
  displayMode,
  onAcceptAll,
  onChangeDisplayMode,
  onNextHunk,
  onPreviousHunk,
  onRevertAll,
  onToggleDiff,
  summary,
  totalHunks
}: DiffActionPillProps) {
  const { t } = useI18n()
  const w = t.workbench

  return (
    <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-900/90 px-3 py-1.5 shadow-2xl backdrop-blur-2xl">
      <div className="flex items-center gap-1.5 pr-2 border-r border-white/10">
        <span className="font-mono text-xs font-semibold text-emerald-400">
          +{summary.additions}
        </span>
        <span className="text-zinc-600 font-mono text-xs">/</span>
        <span className="font-mono text-xs font-semibold text-rose-400">
          -{summary.deletions}
        </span>
      </div>

      <div className="flex items-center rounded-lg border border-white/5 bg-zinc-950/60 p-0.5">
        <button
          aria-label={w.inlineDiff}
          className={cn(
            'flex h-6 items-center gap-1.5 rounded-md px-2 text-[0.6875rem] font-medium transition-all cursor-pointer',
            displayMode === 'inline'
              ? 'bg-white/15 text-white shadow-xs'
              : 'text-zinc-400 hover:text-zinc-200'
          )}
          onClick={() => onChangeDisplayMode('inline')}
          title={w.inlineDiff}
          type="button"
        >
          <Rows3 className="size-3" />
          <span>{w.inlineDiff}</span>
        </button>

        <button
          aria-label={w.splitDiff}
          className={cn(
            'flex h-6 items-center gap-1.5 rounded-md px-2 text-[0.6875rem] font-medium transition-all cursor-pointer',
            displayMode === 'split'
              ? 'bg-white/15 text-white shadow-xs'
              : 'text-zinc-400 hover:text-zinc-200'
          )}
          onClick={() => onChangeDisplayMode('split')}
          title={w.splitDiff}
          type="button"
        >
          <Columns2 className="size-3" />
          <span>{w.splitDiff}</span>
        </button>
      </div>

      {totalHunks > 0 && (
        <div className="flex items-center gap-1 px-1 border-l border-white/10">
          <span className="font-mono text-[0.6875rem] text-zinc-400">
            {w.hunkOf(activeHunkIndex + 1, totalHunks)}
          </span>

          <div className="flex items-center gap-0.5">
            <button
              aria-label={w.previousChange}
              className="rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              onClick={onPreviousHunk}
              title={w.previousChange}
              type="button"
            >
              <ChevronUp className="size-3.5" />
            </button>
            <button
              aria-label={w.nextChange}
              className="rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              onClick={onNextHunk}
              title={w.nextChange}
              type="button"
            >
              <ChevronDown className="size-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-1.5 pl-2 border-l border-white/10">
        <Button
          className="h-6.5 gap-1.5 border border-emerald-500/30 bg-emerald-500/15 px-2.5 text-[0.6875rem] font-medium text-emerald-300 hover:bg-emerald-500/25 cursor-pointer shadow-xs"
          onClick={onAcceptAll}
          size="sm"
        >
          <Check className="size-3" />
          <span>{w.acceptAllChanges}</span>
        </Button>

        <Button
          className="h-6.5 gap-1.5 border border-rose-500/30 bg-rose-500/15 px-2.5 text-[0.6875rem] font-medium text-rose-300 hover:bg-rose-500/25 cursor-pointer shadow-xs"
          onClick={onRevertAll}
          size="sm"
        >
          <RotateCcw className="size-3" />
          <span>{w.revertAllChanges}</span>
        </Button>

        <Button
          className="h-6.5 gap-1 border border-white/10 bg-white/5 px-2 text-[0.6875rem] font-medium text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer"
          onClick={onToggleDiff}
          size="sm"
        >
          <FileCode className="size-3 text-zinc-400" />
          <span>{w.editFile}</span>
        </Button>
      </div>
    </div>
  )
}
