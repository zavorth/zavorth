import {
  Check,
  Code2,
  FileCode,
  FolderOpen,
  GitCompare,
  Save,
  Sparkles
} from 'lucide-react'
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
  const w = t.workbench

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
      <div className="relative flex h-full w-full min-h-0 flex-col items-center justify-center p-8 bg-zinc-950/40 text-center select-none">
        <div className="absolute inset-0 bg-radial from-emerald-500/5 via-transparent to-transparent pointer-events-none" />

        <div className="relative flex max-w-md flex-col items-center rounded-2xl border border-white/10 bg-zinc-900/50 p-8 shadow-2xl backdrop-blur-2xl">
          <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 shadow-inner">
            <Code2 className="size-7" />
          </div>

          <h3 className="text-lg font-semibold tracking-tight text-white">{w.noFileOpen}</h3>
          <p className="mt-2 text-xs leading-relaxed text-zinc-400">{w.noFileDescription}</p>

          <div className="mt-6 flex flex-wrap gap-2">
            <Button
              className="gap-2 border border-emerald-500/30 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
              onClick={onOpenFolder}
              size="sm"
            >
              <FolderOpen className="size-4" />
              <span>{w.openFolder}</span>
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const isPdf = activeTab.language === 'pdf'
  const hasChanges = activeTab.isDirty && hunks.length > 0

  return (
    <div className="relative flex h-full w-full min-h-0 flex-col overflow-hidden bg-zinc-950/80">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/5 bg-zinc-900/40 px-3 text-xs text-zinc-400 backdrop-blur-md">
        <div className="flex items-center gap-2 truncate">
          <FileCode className="size-3.5 shrink-0 text-emerald-400" />
          <span className="truncate font-mono text-[0.6875rem] text-zinc-300">{activeTab.path}</span>
        </div>

        <div className="flex items-center gap-3">
          {activeTab.lineCount !== undefined && (
            <span className="font-mono text-[0.6875rem] text-zinc-500">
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
                : 'border border-white/5 bg-transparent text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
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
              <Check className="size-3 text-zinc-500" />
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
