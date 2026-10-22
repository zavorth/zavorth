import { ArrowRight, Bot, Compass, FileText, Info, PanelRight } from 'lucide-react'
import { useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { openPreview } from '@/store/preview'

import type { WorkbenchTab } from './types'

interface WorkbenchInspectorProps {
  activeTab: WorkbenchTab | null
  currentCwd: string
}

export function WorkbenchInspector({ activeTab, currentCwd }: WorkbenchInspectorProps) {
  const { t } = useI18n()
  const w = t.workbench
  const navigate = useNavigate()

  const handleAskAgent = () => {
    navigate('/')
  }

  return (
    <div className="flex h-full w-full min-h-0 min-w-0 flex-col overflow-y-auto border-l border-white/5 bg-zinc-950/70 p-4 backdrop-blur-xl">
      <div className="flex items-center gap-2 pb-3 border-b border-white/5">
        <Info className="size-4 text-emerald-400" />
        <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
          {w.inspector}
        </h4>
      </div>

      <div className="mt-4 flex flex-col gap-4 text-xs">
        <div>
          <span className="text-[0.6875rem] font-medium text-zinc-500">{w.projectDetails}</span>
          <p className="mt-1 truncate font-mono text-xs text-zinc-300" title={currentCwd}>
            {currentCwd || w.noFolderSelected}
          </p>
        </div>

        {activeTab ? (
          <>
            <div>
              <span className="text-[0.6875rem] font-medium text-zinc-500">{w.activeFile}</span>
              <p className="mt-1 font-mono text-xs text-zinc-200 break-all">{activeTab.name}</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-white/5 bg-white/5 p-2.5">
                <span className="text-[0.625rem] text-zinc-500">{w.fileSize}</span>
                <p className="mt-0.5 font-mono text-xs font-semibold text-emerald-400">
                  {activeTab.byteSize ? `${Math.round(activeTab.byteSize / 1024)} KB` : '—'}
                </p>
              </div>

              <div className="rounded-lg border border-white/5 bg-white/5 p-2.5">
                <span className="text-[0.625rem] text-zinc-500">{w.lines}</span>
                <p className="mt-0.5 font-mono text-xs font-semibold text-emerald-400">
                  {activeTab.lineCount ?? '—'}
                </p>
              </div>
            </div>

            {activeTab.language === 'pdf' && (
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <span className="text-[0.6875rem] font-medium text-zinc-400">PDF Document</span>
                <p className="mt-1 text-[0.6875rem] text-zinc-500">
                  Interactive vector & raster canvas rendering available in editor and side panel.
                </p>
                <Button
                  className="mt-2.5 w-full gap-1.5 border border-white/10 bg-white/5 text-xs text-zinc-200 hover:bg-white/10"
                  onClick={() =>
                    openPreview({
                      kind: 'file',
                      label: activeTab.name,
                      path: activeTab.path,
                      previewKind: 'pdf',
                      source: activeTab.path,
                      url: activeTab.path,
                      dataUrl: activeTab.dataUrl
                    })
                  }
                  size="sm"
                >
                  <PanelRight className="size-3.5 text-emerald-400" />
                  <span>Open in Side Panel</span>
                </Button>
              </div>
            )}

            <div className="mt-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3.5 backdrop-blur-sm">
              <div className="flex items-center gap-2 text-emerald-400">
                <Bot className="size-4" />
                <span className="text-xs font-semibold">Zavorth Agent</span>
              </div>
              <p className="mt-1.5 text-[0.6875rem] leading-relaxed text-zinc-300">
                {w.terminalHelp}
              </p>
              <Button
                className="mt-3 w-full gap-1.5 border border-emerald-500/30 bg-emerald-500/20 text-xs text-emerald-300 hover:bg-emerald-500/30"
                onClick={handleAskAgent}
                size="sm"
              >
                <span>{w.chatMode}</span>
                <ArrowRight className="size-3" />
              </Button>
            </div>
          </>
        ) : (
          <div className="mt-6 flex flex-col items-center justify-center p-4 text-center">
            <FileText className="size-8 text-zinc-600 mb-2" />
            <p className="text-xs text-zinc-500">{w.noFileOpen}</p>
          </div>
        )}
      </div>
    </div>
  )
}
