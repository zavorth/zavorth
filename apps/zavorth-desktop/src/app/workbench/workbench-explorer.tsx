import {
  IconFolder,
  IconFolderOpen,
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
    <div className="flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-[#16171b] select-none text-slate-200">
      {/* Explorer Header */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/[0.06] px-3 bg-[#141518]/90 backdrop-blur-md">
        <div className="flex items-center gap-2 min-w-0 overflow-hidden" title={effectiveCwd || undefined}>
          <IconFolder className="size-3.5 shrink-0 text-amber-400/85" stroke={1.5} />
          <span className="truncate text-xs font-semibold text-slate-100 tracking-tight">
            {rootFolderName || 'Explorador'}
          </span>
          {rootFolderName && (
            <span className="shrink-0 px-1.5 py-0.2 text-[9px] font-mono tracking-wider text-emerald-300 bg-emerald-500/10 rounded border border-emerald-500/20">
              Raiz
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          <Button
            aria-label={w.refresh}
            className="size-6 p-0 text-slate-400 hover:bg-white/[0.05] hover:text-slate-100 rounded cursor-pointer"
            onClick={refreshRoot}
            size="sm"
            variant="ghost"
          >
            <IconRefresh className={cn('size-3.2 text-slate-400 hover:text-slate-200', rootLoading && 'animate-spin text-emerald-400')} />
          </Button>

          <Button
            aria-label={w.openFolder}
            className="size-6 p-0 text-slate-400 hover:bg-white/[0.05] hover:text-slate-100 rounded cursor-pointer"
            onClick={onOpenFolder}
            size="sm"
            variant="ghost"
          >
            <IconFolderOpen className="size-3.2 text-slate-400 hover:text-amber-400" stroke={1.5} />
          </Button>
        </div>
      </div>

      {/* Explorer Body */}
      <div className="relative flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
        {!effectiveCwd ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            {/* Minimalist Apple-grade icon without box/card */}
            <IconFolder className="size-8 text-slate-500/70 mb-2.5" stroke={1.25} />

            <h4 className="text-xs font-medium text-slate-200 tracking-tight">
              Nenhum Projeto Ativo
            </h4>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400/70 max-w-[200px]">
              Selecione uma pasta para navegar e editar seus arquivos.
            </p>

            <button
              type="button"
              onClick={onOpenFolder}
              className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] active:bg-white/[0.12] text-xs font-medium text-slate-200 shadow-xs transition-colors cursor-pointer"
            >
              <IconFolderOpen className="size-3.5 text-slate-400" stroke={1.5} />
              <span>{w.openFolder}</span>
              <kbd className="ml-1 px-1 py-0.2 text-[9px] font-mono rounded bg-white/10 text-slate-400 border border-white/10">
                Ctrl+O
              </kbd>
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
