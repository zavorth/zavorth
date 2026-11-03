import {
  IconFolderFilled,
  IconFolderOpen,
  IconFolderPlus,
  IconRefresh
} from '@tabler/icons-react'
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
    noFolderSelected: 'Nenhum projeto selecionado'
  }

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

  // Primary root directory name (pasta chefe)
  const rootFolderName = effectiveCwd
    ? (effectiveCwd.split(/[\\/]+/).filter(Boolean).pop() ?? effectiveCwd)
    : ''

  return (
    <div className="flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-(--ui-bg-surface)/95 dark:bg-[#090d15] select-none">
      {/* Explorer Header */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-(--ui-border-subtle) px-3 bg-(--ui-bg-chrome)/70 backdrop-blur-md">
        <div className="flex items-center gap-2 min-w-0 overflow-hidden" title={effectiveCwd || undefined}>
          <IconFolderFilled className="size-3.5 shrink-0 text-amber-400" />
          <span className="truncate text-xs font-semibold text-(--ui-text-primary) tracking-tight">
            {rootFolderName || 'Explorador'}
          </span>
          {rootFolderName && (
            <span className="shrink-0 px-1 py-0.2 text-[9px] font-mono tracking-wider text-emerald-400/90 bg-emerald-500/10 rounded border border-emerald-500/20">
              Raiz
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          <Button
            aria-label={w.refresh}
            className="size-6 p-0 text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-(--ui-text-primary) rounded-md cursor-pointer"
            onClick={refreshRoot}
            size="sm"
            variant="ghost"
          >
            <IconRefresh className={cn('size-3.2 text-slate-400 hover:text-slate-200', rootLoading && 'animate-spin text-emerald-400')} />
          </Button>

          <Button
            aria-label={w.openFolder}
            className="size-6 p-0 text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-(--ui-text-primary) rounded-md cursor-pointer"
            onClick={onOpenFolder}
            size="sm"
            variant="ghost"
          >
            <IconFolderOpen className="size-3.2 text-slate-400 hover:text-emerald-400" />
          </Button>
        </div>
      </div>

      {/* Explorer Body */}
      <div className="relative flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
        {!effectiveCwd ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            {/* Elegant glass orb emblem */}
            <div className="relative mb-3 flex size-12 items-center justify-center rounded-2xl bg-gradient-to-b from-white/10 to-white/[0.02] border border-white/10 shadow-[0_8px_20px_rgba(0,0,0,0.25)] backdrop-blur-xl">
              <IconFolderOpen className="size-5 text-amber-400" stroke={1.75} />
            </div>

            <h4 className="text-xs font-semibold text-(--ui-text-primary) tracking-tight">
              Nenhum Projeto Ativo
            </h4>
            <p className="mt-1.5 text-[11px] leading-relaxed text-(--ui-text-tertiary) max-w-[190px]">
              Selecione uma pasta de trabalho para navegar e editar seus arquivos.
            </p>

            <button
              type="button"
              onClick={onOpenFolder}
              className="mt-4 group relative inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 active:bg-emerald-500/25 text-xs font-medium text-emerald-300 shadow-sm backdrop-blur-md transition-all duration-200 cursor-pointer"
            >
              <IconFolderOpen className="size-3.5 text-emerald-400 group-hover:scale-105 transition-transform" />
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
