import {
  Check,
  FileCode,
  RotateCcw
} from '@/lib/icons'
import {
  IconChevronDown,
  IconChevronUp,
  IconLayoutColumns,
  IconLayoutRows
} from '@tabler/icons-react'
import { AnimatedIcon } from '@/components/ui/animated-icon'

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
  const w = t.workbench ?? {
    inlineDiff: 'Inline',
    splitDiff: 'Split',
    hunkOf: (current: number, total: number) => `${current} of ${total}`,
    previousChange: 'Previous change',
    nextChange: 'Next change',
    acceptAllChanges: 'Accept all',
    revertAllChanges: 'Revert all',
    editFile: 'Edit file',
  }

  return (
    <div className="flex items-center gap-2 rounded-xl border border-(--ui-border-subtle) bg-(--ui-bg-card) px-3 py-1.5 shadow-2xl backdrop-blur-2xl">
      <div className="flex items-center gap-1.5 pr-2 border-r border-(--ui-border-subtle)">
        <span className="font-mono text-xs font-semibold text-emerald-400">
          +{summary.additions}
        </span>
        <span className="text-(--ui-text-tertiary) font-mono text-xs">/</span>
        <span className="font-mono text-xs font-semibold text-rose-400">
          -{summary.deletions}
        </span>
      </div>

      <div className="flex items-center rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-surface) p-0.5">
        <button
          aria-label={w.inlineDiff}
          className={cn(
            'flex h-6 items-center gap-1.5 rounded-md px-2 text-[0.6875rem] font-medium transition-all cursor-pointer',
            displayMode === 'inline'
              ? 'bg-(--ui-bg-chrome) text-(--ui-text-primary) shadow-xs'
              : 'text-(--ui-text-secondary) hover:text-(--ui-text-primary)'
          )}
          onClick={() => onChangeDisplayMode('inline')}
          title={w.inlineDiff}
          type="button"
        >
          <IconLayoutRows className="size-3" />
          <span>{w.inlineDiff}</span>
        </button>

        <button
          aria-label={w.splitDiff}
          className={cn(
            'flex h-6 items-center gap-1.5 rounded-md px-2 text-[0.6875rem] font-medium transition-all cursor-pointer',
            displayMode === 'split'
              ? 'bg-(--ui-bg-chrome) text-(--ui-text-primary) shadow-xs'
              : 'text-(--ui-text-secondary) hover:text-(--ui-text-primary)'
          )}
          onClick={() => onChangeDisplayMode('split')}
          title={w.splitDiff}
          type="button"
        >
          <IconLayoutColumns className="size-3" />
          <span>{w.splitDiff}</span>
        </button>
      </div>

      {totalHunks > 0 && (
        <div className="flex items-center gap-1 px-1 border-l border-(--ui-border-subtle)">
          <span className="font-mono text-[0.6875rem] text-(--ui-text-secondary)">
            {'hunkOf' in w && typeof (w as Record<string, unknown>).hunkOf === 'function'
              ? (w as unknown as Record<string, (a: number, b: number) => string>).hunkOf(activeHunkIndex + 1, totalHunks)
              : `${activeHunkIndex + 1} / ${totalHunks}`}
          </span>

          <div className="flex items-center gap-0.5">
            <button
              aria-label={w.previousChange}
              className="rounded-md p-1 text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-(--ui-text-primary) transition-colors cursor-pointer"
              onClick={onPreviousHunk}
              title={w.previousChange}
              type="button"
            >
              <IconChevronUp className="size-3.5" />
            </button>
            <button
              aria-label={w.nextChange}
              className="rounded-md p-1 text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-(--ui-text-primary) transition-colors cursor-pointer"
              onClick={onNextHunk}
              title={w.nextChange}
              type="button"
            >
              <IconChevronDown className="size-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-1.5 pl-2 border-l border-(--ui-border-subtle)">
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
          className="h-6.5 gap-1 border border-(--ui-border-subtle) bg-(--ui-bg-surface) px-2 text-[0.6875rem] font-medium text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-(--ui-text-primary) cursor-pointer"
          onClick={onToggleDiff}
          size="sm"
        >
          <FileCode className="size-3 text-(--ui-text-tertiary)" />
          <span>{w.editFile}</span>
        </Button>
      </div>
    </div>
  )
}
