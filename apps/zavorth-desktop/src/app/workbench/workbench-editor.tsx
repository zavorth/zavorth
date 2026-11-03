import {
  Check,
  FileCode,
  Save
} from '@/lib/icons'
import {
  IconCode,
  IconFolderOpen,
  IconGitCompare,
  IconSearch,
  IconSparkles,
  IconTerminal2,
  IconDeviceFloppy
} from '@tabler/icons-react'
import { FileTreeIcon } from '@/components/file-tree-icons'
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
  onQuickOpen?: () => void
  onToggleTerminal?: () => void
  ghostStreamer?: GhostStreamerState | null
}

export function WorkbenchEditor({
  activeTab,
  ghostStreamer,
  isSaving,
  onContentChange,
  onOpenFolder,
  onQuickOpen,
  onSave,
  onToggleTerminal
}: WorkbenchEditorProps) {
  const { t } = useI18n()
  const w = t.workbench ?? {
    noFileOpen: 'Nenhum Arquivo Selecionado',
    noFileDescription: 'Selecione um arquivo no explorador à esquerda para visualizar e editar seu conteúdo.',
    lines: 'linhas',
    openFolder: 'Abrir Pasta',
    save: 'Salvar',
    revert: 'Reverter',
    saving: 'Salvando...',
    saved: 'Salvo',
    diffView: 'Comparar Alterações',
    editFile: 'Editar Arquivo'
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
    (newContent: string) => {
      if (activeTab) {
        onContentChange(activeTab.id, newContent)
      }
    },
    [activeTab, onContentChange]
  )

  const handleSave = useCallback(() => {
    if (activeTab) {
      onSave(activeTab)
    }
  }, [activeTab, onSave])

  const handleRevertAll = useCallback(() => {
    if (activeTab) {
      onContentChange(activeTab.id, activeTab.originalContent)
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
      <div className="relative flex h-full w-full min-h-0 flex-col items-center justify-center p-8 bg-[#0c0f17] text-center select-none overflow-hidden text-slate-300">
        {/* Minimalist Apple / Linear inspired center layout without square cards */}
        <div className="relative flex max-w-sm w-full flex-col items-center">
          <IconCode className="size-9 text-slate-500/70 mb-3" stroke={1.25} />

          <h3 className="text-sm font-medium tracking-tight text-slate-200">
            {w.noFileOpen || 'Bancada de Desenvolvimento'}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-400/70 max-w-xs">
            {w.noFileDescription || 'Selecione um arquivo no explorador à esquerda ou utilize os atalhos rápidos.'}
          </p>

          {/* Quick interactive shortcut action rows */}
          <div className="mt-6 flex flex-col gap-1 w-full text-left">
            <button
              type="button"
              onClick={onOpenFolder}
              className="flex items-center justify-between px-3.5 py-2 rounded-lg text-xs font-normal text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] transition-colors cursor-pointer group"
            >
              <span className="flex items-center gap-2.5">
                <IconFolderOpen className="size-3.5 text-slate-500 group-hover:text-slate-300 transition-colors" stroke={1.5} />
                <span>Abrir Pasta</span>
              </span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white/[0.05] border border-white/[0.08] rounded text-slate-400 group-hover:text-slate-200">
                Ctrl+O
              </kbd>
            </button>

            {onQuickOpen && (
              <button
                type="button"
                onClick={onQuickOpen}
                className="flex items-center justify-between px-3.5 py-2 rounded-lg text-xs font-normal text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] transition-colors cursor-pointer group"
              >
                <span className="flex items-center gap-2.5">
                  <IconSearch className="size-3.5 text-slate-500 group-hover:text-slate-300 transition-colors" stroke={1.5} />
                  <span>Buscar Arquivo</span>
                </span>
                <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white/[0.05] border border-white/[0.08] rounded text-slate-400 group-hover:text-slate-200">
                  Ctrl+P
                </kbd>
              </button>
            )}

            {onToggleTerminal && (
              <button
                type="button"
                onClick={onToggleTerminal}
                className="flex items-center justify-between px-3.5 py-2 rounded-lg text-xs font-normal text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] transition-colors cursor-pointer group"
              >
                <span className="flex items-center gap-2.5">
                  <IconTerminal2 className="size-3.5 text-slate-500 group-hover:text-slate-300 transition-colors" stroke={1.5} />
                  <span>Terminal</span>
                </span>
                <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white/[0.05] border border-white/[0.08] rounded text-slate-400 group-hover:text-slate-200">
                  Ctrl+`
                </kbd>
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  const isPdf = activeTab.language === 'pdf'
  const hasChanges = activeTab.isDirty && hunks.length > 0

  return (
    <div className="relative flex h-full w-full min-h-0 flex-col overflow-hidden bg-[#0c0f17]">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#0a0d14]/80 px-3 text-xs text-slate-400 backdrop-blur-md">
        <div className="flex items-center gap-2 truncate">
          <FileTreeIcon isDirectory={false} name={activeTab.name} size={14} />
          <span className="truncate font-mono text-[11px] text-slate-200">{activeTab.path}</span>
        </div>

        <div className="flex items-center gap-3">
          {activeTab.lineCount !== undefined && (
            <span className="font-mono text-[11px] text-slate-500">
              {activeTab.lineCount} {w.lines}
            </span>
          )}

          {!isPdf && hasChanges && (
            <Button
              className={cn(
                'h-6 gap-1.5 px-2.5 text-[11px] font-medium transition-all cursor-pointer',
                isDiffActive
                  ? 'border border-emerald-500/40 bg-emerald-500/25 text-emerald-300 shadow-xs'
                  : 'border border-amber-500/30 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
              )}
              onClick={handleToggleDiff}
              size="sm"
            >
              <IconGitCompare className="size-3 text-sky-400" />
              <span>
                {isDiffActive
                  ? w.editFile
                  : `${w.diffView} (+${summary.additions}/-${summary.deletions})`}
              </span>
            </Button>
          )}

          <Button
            className={cn(
              'h-6 gap-1.5 px-2.5 text-[11px] font-medium transition-all cursor-pointer',
              activeTab.isDirty
                ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                : 'border border-white/[0.08] bg-transparent text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
            )}
            disabled={!activeTab.isDirty || isSaving}
            onClick={handleSave}
            size="sm"
          >
            {isSaving ? (
              <IconSparkles className="size-3 animate-spin text-sky-400" />
            ) : activeTab.isDirty ? (
              <Save className="size-3 text-emerald-400" />
            ) : (
              <Check className="size-3 text-slate-500" />
            )}
            <span>{isSaving ? w.saving : activeTab.isDirty ? w.save : w.saved}</span>
          </Button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 min-w-0 overflow-hidden bg-[#0c0f17]">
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
          <div className="relative h-full w-full min-h-0 overflow-hidden bg-[#0c0f17]">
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
