import {
  IconChevronDown,
  IconChevronRight,
  IconDots,
  IconFolderOpen,
  IconRefresh
} from '@tabler/icons-react'
import { useCallback, useState } from 'react'

import { ProjectTree } from '@/app/right-sidebar/files/tree'
import { useProjectTree } from '@/app/right-sidebar/files/use-project-tree'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

interface WorkbenchExplorerProps {
  currentCwd: string
  onOpenFile: (path: string) => void
  onOpenFolder: () => void
}

export function WorkbenchExplorer({ currentCwd, onOpenFile, onOpenFolder }: WorkbenchExplorerProps) {
  const { t } = useI18n()
  const w = t.workbench ?? {
    files: 'Files',
    refresh: 'Refresh',
    openFolder: 'Open Folder',
    noFolderSelected: 'No project selected'
  }

  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState(true)
  const [isOutlineOpen, setIsOutlineOpen] = useState(false)
  const [isTimelineOpen, setIsTimelineOpen] = useState(false)

  const {
    collapseNonce,
    data,
    effectiveCwd,
    loadChildren,
    openState,
    refreshRoot,
    rootLoading,
    setNodeOpen
  } = useProjectTree(currentCwd)

  const handleActivateFile = useCallback(
    (filePath: string) => {
      onOpenFile(filePath)
    },
    [onOpenFile]
  )

  const handleActivateFolder = useCallback(
    (folderPath: string) => {
      setNodeOpen(folderPath, !openState[folderPath])
    },
    [openState, setNodeOpen]
  )

  const rootFolderName = effectiveCwd
    ? (effectiveCwd.split(/[\\/]+/).filter(Boolean).pop() ?? effectiveCwd)
    : 'DEV WORKSPACE'

  return (
    <div className="flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-[#121215] select-none text-slate-300 font-sans">
      {/* 1. Explorer Top Header */}
      <div className="flex h-8 shrink-0 items-center justify-between px-3 border-b border-white/[0.04] bg-[#121215]">
        <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          Explorer
        </span>

        <div className="flex items-center gap-1">
          <Button
            aria-label={w.refresh}
            className="size-5 p-0 text-slate-400 hover:bg-white/[0.06] hover:text-slate-100 rounded cursor-pointer"
            onClick={refreshRoot}
            size="sm"
            variant="ghost"
          >
            <IconRefresh className={cn('size-3.5', rootLoading && 'animate-spin text-emerald-400')} />
          </Button>

          <Button
            aria-label="More Explorer Actions"
            className="size-5 p-0 text-slate-400 hover:bg-white/[0.06] hover:text-slate-100 rounded cursor-pointer"
            onClick={onOpenFolder}
            size="sm"
            variant="ghost"
          >
            <IconDots className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* 2. Workspace Project Root Accordion */}
      <div className="flex flex-col flex-1 min-h-0 min-w-0 overflow-hidden">
        <button
          type="button"
          onClick={() => setIsWorkspaceOpen(prev => !prev)}
          className="flex h-6 shrink-0 items-center gap-1 px-1.5 text-[11px] font-bold tracking-tight text-slate-200 uppercase hover:bg-white/[0.04] transition-colors cursor-pointer text-left w-full border-b border-white/[0.03]"
        >
          {isWorkspaceOpen ? (
            <IconChevronDown className="size-3.5 text-slate-400" stroke={2} />
          ) : (
            <IconChevronRight className="size-3.5 text-slate-400" stroke={2} />
          )}
          <span className="truncate">{rootFolderName}</span>
        </button>

        {isWorkspaceOpen && (
          <div className="relative flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
            {!effectiveCwd ? (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                <IconFolderOpen className="size-8 text-slate-500/80 mb-3" stroke={1.5} />
                <h4 className="text-xs font-semibold text-slate-200 tracking-tight">
                  No Active Workspace
                </h4>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400/80 max-w-[190px]">
                  Select a working directory to browse and edit project source files.
                </p>
                <button
                  type="button"
                  onClick={onOpenFolder}
                  className="mt-4 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] active:bg-white/[0.12] border border-white/[0.08] text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                >
                  <IconFolderOpen className="size-3.5 text-slate-400" stroke={1.75} />
                  <span>{w.openFolder}</span>
                </button>
              </div>
            ) : (
              <ProjectTree
                collapseNonce={collapseNonce}
                cwd={effectiveCwd}
                data={data}
                onActivateFile={handleActivateFile}
                onActivateFolder={handleActivateFolder}
                onLoadChildren={loadChildren}
                onNodeOpenChange={setNodeOpen}
                onPreviewFile={handleActivateFile}
                openState={openState}
              />
            )}
          </div>
        )}

        {/* 3. Accordion Footers: Outline & Timeline */}
        <div className="shrink-0 flex flex-col border-t border-white/[0.04] bg-[#121215]">
          <button
            type="button"
            onClick={() => setIsOutlineOpen(prev => !prev)}
            className="flex h-6 items-center gap-1 px-1.5 text-[11px] font-semibold text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] transition-colors cursor-pointer text-left w-full border-b border-white/[0.02]"
          >
            {isOutlineOpen ? (
              <IconChevronDown className="size-3.5" stroke={2} />
            ) : (
              <IconChevronRight className="size-3.5" stroke={2} />
            )}
            <span>Outline</span>
          </button>

          {isOutlineOpen && (
            <div className="px-3 py-2 text-[10px] text-slate-500 font-mono">
              No symbols detected in active document.
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsTimelineOpen(prev => !prev)}
            className="flex h-6 items-center gap-1 px-1.5 text-[11px] font-semibold text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] transition-colors cursor-pointer text-left w-full"
          >
            {isTimelineOpen ? (
              <IconChevronDown className="size-3.5" stroke={2} />
            ) : (
              <IconChevronRight className="size-3.5" stroke={2} />
            )}
            <span>Timeline</span>
          </button>

          {isTimelineOpen && (
            <div className="px-3 py-2 text-[10px] text-slate-500 font-mono">
              Git history tracking synchronized.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
