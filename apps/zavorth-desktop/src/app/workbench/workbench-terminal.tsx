import { ChevronDown, Terminal as TerminalIcon } from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { useEffect } from 'react'

import { TerminalPaneChrome } from '@/app/right-sidebar/terminal/chrome'
import { setTerminalTakeover } from '@/app/right-sidebar/store'
import { ensureTerminal } from '@/app/right-sidebar/terminal/terminals'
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

  useEffect(() => {
    if (isOpen) {
      setTerminalTakeover(true)
      ensureTerminal()
    }
  }, [isOpen])

  return (
    <div className="flex w-full flex-col border-t border-(--ui-border-subtle) bg-(--ui-bg-chrome) transition-all">
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-(--ui-border-subtle) bg-(--ui-bg-surface) px-3">
        <div className="flex items-center gap-2">
          <TerminalIcon className="size-3.5 text-emerald-400" />
          <span className="text-xs font-semibold text-(--ui-text-primary)">{w.terminal}</span>
          <span className="text-[0.625rem] text-(--ui-text-tertiary) font-mono">node-pty / local</span>
        </div>

        <Button
          aria-label={w.toggleTerminal}
          className="size-5 p-0 text-(--ui-text-secondary) hover:text-(--ui-text-primary) cursor-pointer"
          onClick={onToggle}
          size="sm"
          variant="ghost"
        >
          {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
        </Button>
      </div>

      <TerminalFailureBanner />

      {isOpen && (
        <div className="relative h-48 min-h-0 w-full overflow-hidden bg-(--ui-terminal-surface-background)">
          <TerminalPaneChrome />
        </div>
      )}
    </div>
  )
}
