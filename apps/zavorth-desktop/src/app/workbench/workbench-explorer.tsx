import { FolderOpen, FolderTree, RefreshCw } from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { useCallback } from 'react'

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
    files: 'Arquivos',
    refresh: 'Atualizar',
    openFolder: 'Abrir Pasta',
    noFolderSelected: 'Nenhuma pasta selecionada'
  }

  const {
    collapseNonce,
    data,
    effectiveCwd,
    loadChildren,
    openState,
    refreshRoot,
    rootError,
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

  const folderName = effectiveCwd.split(/[\\/]+/).filter(Boolean).pop() ?? effectiveCwd

  return (
    <div className="flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-(--ui-bg-surface)/90 dark:bg-[#0c1017] backdrop-blur-md">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-(--ui-border-subtle) px-3 bg-(--ui-bg-chrome)/60 backdrop-blur-sm">
        <div className="flex items-center gap-2 overflow-hidden">
          <FolderTree className="size-3.5 shrink-0 text-emerald-400" />
          <span className="truncate text-xs font-medium text-(--ui-text-primary)">
            {folderName || w.files}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <Button
            aria-label={w.refresh}
            className="size-6 p-0 text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-(--ui-text-primary)"
            onClick={refreshRoot}
            size="sm"
            variant="ghost"
          >
            <RefreshCw className={cn('size-3', rootLoading && 'animate-spin text-emerald-400')} />
          </Button>

          <Button
            aria-label={w.openFolder}
            className="size-6 p-0 text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-(--ui-text-primary)"
            onClick={onOpenFolder}
            size="sm"
            variant="ghost"
          >
            <FolderOpen className="size-3 text-emerald-400" />
          </Button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 min-w-0 overflow-y-auto">
        {!effectiveCwd ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center select-none">
            <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-gradient-to-b from-white/10 to-white/[0.02] border border-white/10 shadow-sm backdrop-blur-md">
              <FolderTree className="size-5 text-emerald-400 opacity-80" />
            </div>
            <p className="text-xs text-(--ui-text-tertiary) max-w-[180px] leading-relaxed">
              {w.noFolderSelected}
            </p>
            <button
              type="button"
              onClick={onOpenFolder}
              className="mt-4 group relative inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 active:bg-emerald-500/25 text-xs font-medium text-emerald-300 shadow-sm backdrop-blur-md transition-all duration-200 cursor-pointer"
            >
              <FolderOpen className="size-3.5 text-emerald-400 group-hover:scale-105 transition-transform" />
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
    </div>
  )
}
