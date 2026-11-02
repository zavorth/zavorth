import {
  Check,
  FileCode,
  Save
} from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { useCallback, useMemo, useState } from 'react'
import { useStore } from '@nanostores/react'

import { CodeEditor } from '@/components/chat/code-editor'
import { PdfViewer } from '@/components/pdf-viewer'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { DiffEngine } from '@/domain/workbench/diff/DiffEngine'
import { DiffReviewState } from '@/domain/workbench/diff/DiffReviewState'
import { GhostStreamerState } from '@/domain/workbench/streamer/GhostStreamerState'
import { $ghostStreamer } from '@/store/ghost-streamer'

import type { DiffDisplayMode, WorkbenchTab } from './types'
import { DiffActionPill } from './diff/DiffActionPill'
import { DiffInlineView } from './diff/DiffInlineView'
import { DiffSplitView } from './diff/DiffSplitView'
import { GhostCursorOverlay } from './ghost/GhostCursorOverlay'

interface WorkbenchEditorProps {
  activeTab: WorkbenchTab | null
  isSaving: boolean
  onContentChange: (tabId: string, content: string) => void
  onSave: (tab: WorkbenchTab) => void
  onOpenFolder: () => void
  ghostStreamer?: GhostStreamerState | null
}

export function WorkbenchEditor({
  activeTab,
  ghostStreamer,
  isSaving,
  onContentChange,
  onOpenFolder,
  onSave
}: WorkbenchEditorProps) {
  const { t } = useI18n()
  const w = t.workbench ?? {
    noFileOpen: 'Nenhum Arquivo Selecionado',
    noFileDescription: 'Selecione um arquivo no explorador à esquerda para visualizar e editar seu conteúdo.',
    lines: 'linhas',
    openFolder: 'Abrir Pasta',
    save: 'Salvar',
    revert: 'Reverter'
  }

  const [isDiffActive, setIsDiffActive] = useState(false)
  const [displayMode, setDisplayMode] = useState<DiffDisplayMode>('inline')
  const [activeHunkIndex, setActiveHunkIndex] = useState(0)

  const diffEngine = useMemo(() => new DiffEngine(), [])
  const storeStreamer = useStore($ghostStreamer)

  const activeStreamerState = useMemo(() => {
    if (ghostStreamer !== undefined) {
      return ghostStreamer
    }
    if (activeTab?.ghostStreamer) {
      return new GhostStreamerState(activeTab.ghostStreamer)
    }
    if (
      storeStreamer.isActive &&
      (!storeStreamer.targetFilePath ||
        storeStreamer.targetFilePath === activeTab?.path ||
        storeStreamer.targetFilePath === activeTab?.name)
    ) {
      return storeStreamer
    }
    return null
  }, [ghostStreamer, activeTab, storeStreamer])

  const hunks = useMemo(() => {
    if (!activeTab || !activeTab.isDirty) {
      return []
    }
    return diffEngine.computeUnifiedDiff(activeTab.originalContent, activeTab.content)
  }, [activeTab, diffEngine])

  const summary = useMemo(() => {
    return diffEngine.computeSummary(hunks)
  }, [diffEngine, hunks])

  const reviewState = useMemo(() => {
    if (!activeTab) return null
    return new DiffReviewState(
      activeTab.originalContent,
      activeTab.content,
      hunks,
      activeHunkIndex
    )
  }, [activeTab, hunks, activeHunkIndex])

  const handleChange = useCallback(
    (value: string) => {
      if (activeTab) {
        onContentChange(activeTab.id, value)
      }
    },
    [activeTab, onContentChange]
  )

  const handleSave = useCallback(() => {
    if (activeTab) {
      onSave(activeTab)
      setIsDiffActive(false)
    }
  }, [activeTab, onSave])

  const handleRevertAll = useCallback(() => {
    if (activeTab) {
      onContentChange(activeTab.id, activeTab.originalContent)
      setIsDiffActive(false)
    }
  }, [activeTab, onContentChange])

  const handlePreviousHunk = useCallback(() => {
    if (reviewState) {
      const next = reviewState.previousHunk()
      setActiveHunkIndex(next.activeHunkIndex)
    }
  }, [reviewState])

  const handleNextHunk = useCallback(() => {
    if (reviewState) {
      const next = reviewState.nextHunk()
      setActiveHunkIndex(next.activeHunkIndex)
    }
  }, [reviewState])

  const handleToggleDiff = useCallback(() => {
    setIsDiffActive(prev => !prev)
  }, [])

  if (!activeTab) {
    return (
      <div className="relative flex h-full w-full min-h-0 flex-col items-center justify-center p-8 bg-(--ui-bg-surface) text-center select-none overflow-hidden">
        {/* Apple-style ethereal ambient illumination */}
        <div className="absolute w-[420px] h-[420px] rounded-full bg-emerald-500/5 blur-3xl pointer-events-none -top-16 -left-16" />
        <div className="absolute w-[360px] h-[360px] rounded-full bg-sky-500/5 blur-3xl pointer-events-none -bottom-16 -right-16" />

        {/* Refined Apple Frosted Glass Card */}
        <div className="relative flex max-w-sm flex-col items-center rounded-3xl border border-white/10 dark:border-white/[0.08] bg-white/[0.03] dark:bg-black/30 p-8 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-2xl transition-all duration-300 hover:border-white/20">
          {/* Subtle floating glass badge */}
          <div className="relative mb-4 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-b from-white/10 to-white/[0.02] border border-white/15 shadow-[0_4px_16px_rgba(0,0,0,0.25)]">
            <div className="absolute inset-0 rounded-2xl bg-radial from-emerald-400/20 via-transparent to-transparent opacity-70" />
            <FileCode className="size-6 text-(--ui-text-primary) drop-shadow-[0_2px_8px_rgba(255,255,255,0.2)]" />
          </div>

          <h3 className="text-sm font-semibold tracking-tight text-(--ui-text-primary)">
            {w.noFileOpen}
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-(--ui-text-tertiary) max-w-[260px]">
            {w.noFileDescription}
          </p>
        </div>
      </div>
    )
  }

  const isPdf = activeTab.language === 'pdf'
  const hasChanges = activeTab.isDirty && hunks.length > 0

  return (
    <div className="relative flex h-full w-full min-h-0 flex-col overflow-hidden bg-(--ui-bg-surface)">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-(--ui-border-subtle) bg-(--ui-bg-chrome) px-3 text-xs text-(--ui-text-secondary) backdrop-blur-md">
        <div className="flex items-center gap-2 truncate">
          <FileCode className="size-3.5 shrink-0 text-emerald-400" />
          <span className="truncate font-mono text-[0.6875rem] text-(--ui-text-primary)">{activeTab.path}</span>
        </div>

        <div className="flex items-center gap-3">
          {activeTab.lineCount !== undefined && (
            <span className="font-mono text-[0.6875rem] text-(--ui-text-tertiary)">
              {activeTab.lineCount} {w.lines}
            </span>
          )}

          {!isPdf && hasChanges && (
            <Button
              className={cn(
                'h-6 gap-1.5 px-2.5 text-[0.6875rem] font-medium transition-all cursor-pointer',
                isDiffActive
                  ? 'border border-emerald-500/40 bg-emerald-500/25 text-emerald-300 shadow-xs'
                  : 'border border-amber-500/30 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
              )}
              onClick={handleToggleDiff}
              size="sm"
            >
              <GitCompare className="size-3" />
              <span>
                {isDiffActive
                  ? w.editFile
                  : `${w.diffView} (+${summary.additions}/-${summary.deletions})`}
              </span>
            </Button>
          )}

          <Button
            className={cn(
              'h-6 gap-1.5 px-2.5 text-[0.6875rem] font-medium transition-all cursor-pointer',
              activeTab.isDirty
                ? 'border border-emerald-500/30 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                : 'border border-(--ui-border-subtle) bg-transparent text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-(--ui-text-primary)'
            )}
            disabled={!activeTab.isDirty || isSaving}
            onClick={handleSave}
            size="sm"
          >
            {isSaving ? (
              <Sparkles className="size-3 animate-spin text-emerald-400" />
            ) : activeTab.isDirty ? (
              <Save className="size-3 text-emerald-400" />
            ) : (
              <Check className="size-3 text-(--ui-text-tertiary)" />
            )}
            <span>{isSaving ? w.saving : activeTab.isDirty ? w.save : w.saved}</span>
          </Button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 min-w-0 overflow-hidden">
        {isPdf ? (
          <PdfViewer
            className="h-full w-full"
            dataUrl={activeTab.dataUrl}
            fileName={activeTab.name}
          />
        ) : isDiffActive && hasChanges ? (
          <div className="relative flex h-full w-full min-h-0 flex-col overflow-hidden">
            <div className="absolute top-3 right-4 z-20">
              <DiffActionPill
                activeHunkIndex={activeHunkIndex}
                displayMode={displayMode}
                onAcceptAll={handleSave}
                onChangeDisplayMode={setDisplayMode}
                onNextHunk={handleNextHunk}
                onPreviousHunk={handlePreviousHunk}
                onRevertAll={handleRevertAll}
                onToggleDiff={handleToggleDiff}
                summary={summary}
                totalHunks={hunks.length}
              />
            </div>

            <div className="relative h-full w-full min-h-0">
              {displayMode === 'inline' ? (
                <DiffInlineView
                  activeHunkIndex={activeHunkIndex}
                  hunks={hunks}
                  onSelectHunk={setActiveHunkIndex}
                />
              ) : (
                <DiffSplitView hunks={hunks} />
              )}
              <GhostCursorOverlay streamerState={activeStreamerState} />
            </div>
          </div>
        ) : (
          <div className="relative h-full w-full min-h-0 overflow-hidden">
            <CodeEditor
              filePath={activeTab.path}
              initialValue={activeTab.originalContent}
              key={activeTab.id}
              onChange={handleChange}
              onSave={handleSave}
            />
            <GhostCursorOverlay streamerState={activeStreamerState} />
          </div>
        )}
      </div>
    </div>
  )
}
