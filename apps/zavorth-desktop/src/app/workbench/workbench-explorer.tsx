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
  const w = t.workbench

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
    <div className="flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden border-r border-(--ui-border-subtle) bg-(--ui-bg-sidebar)">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-(--ui-border-subtle) px-3">
        <div className="flex items-center gap-1.5 overflow-hidden">
          <FolderTree className="size-3.5 shrink-0 text-emerald-400" />
          <span className="truncate text-xs font-semibold text-(--ui-text-primary)">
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
            <FolderOpen className="size-3" />
          </Button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 min-w-0 overflow-y-auto">
        {!effectiveCwd ? (
          <div className="flex h-full flex-col items-center justify-center p-4 text-center">
            <p className="text-xs text-(--ui-text-tertiary)">{w.noFolderSelected}</p>
            <Button
              className="mt-3 gap-1.5 border border-(--ui-border-subtle) bg-(--ui-bg-surface) text-xs text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-(--ui-text-primary)"
              onClick={onOpenFolder}
              size="sm"
            >
              <FolderOpen className="size-3.5" />
              <span>{w.openFolder}</span>
            </Button>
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
            openState={openState}
          />
        )}
      </div>
    </div>
  )
}
