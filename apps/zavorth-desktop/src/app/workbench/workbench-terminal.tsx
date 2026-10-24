import { ChevronDown, ChevronUp, Terminal as TerminalIcon } from 'lucide-react'

import { TerminalPaneChrome } from '@/app/right-sidebar/terminal/chrome'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { TerminalFailureBanner } from './terminal/TerminalFailureBanner'

interface WorkbenchTerminalProps {
  isOpen: boolean
  onToggle: () => void
}

export function WorkbenchTerminal({ isOpen, onToggle }: WorkbenchTerminalProps) {
  const { t } = useI18n()
  const w = t.workbench

  return (
    <div className="flex w-full flex-col border-t border-white/5 bg-zinc-950/90 backdrop-blur-xl transition-all">
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-white/5 bg-zinc-900/60 px-3">
        <div className="flex items-center gap-2">
          <TerminalIcon className="size-3.5 text-emerald-400" />
          <span className="text-xs font-semibold text-zinc-300">{w.terminal}</span>
          <span className="text-[0.625rem] text-zinc-500 font-mono">node-pty / local</span>
        </div>

        <Button
          aria-label={w.toggleTerminal}
          className="size-5 p-0 text-zinc-400 hover:text-white cursor-pointer"
          onClick={onToggle}
          size="sm"
          variant="ghost"
        >
          {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
        </Button>
      </div>

      <TerminalFailureBanner />

      {isOpen && (
        <div className="relative h-48 min-h-0 w-full overflow-hidden bg-black/40">
          <TerminalPaneChrome />
        </div>
      )}
    </div>
  )
}
