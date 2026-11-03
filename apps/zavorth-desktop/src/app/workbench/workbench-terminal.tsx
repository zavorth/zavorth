import { ChevronDown, Terminal as TerminalIcon } from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { useEffect } from 'react'

import { TerminalPaneChrome } from '@/app/right-sidebar/terminal/chrome'
import { setTerminalTakeover } from '@/app/right-sidebar/store'
import { ensureTerminal } from '@/app/right-sidebar/terminal/terminals'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { TerminalFailureBanner } from './terminal/TerminalFailureBanner'

interface WorkbenchTerminalProps {
  height?: number
  isOpen: boolean
  onHeightChange?: (height: number) => void
  onToggle: () => void
}

export function WorkbenchTerminal({
  height = 192,
  isOpen,
  onHeightChange,
  onToggle
}: WorkbenchTerminalProps) {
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
      {isOpen && onHeightChange && (
        <div
          role="separator"
          aria-orientation="horizontal"
          tabIndex={0}
          onDoubleClick={onToggle}
          onMouseDown={e => {
            e.preventDefault()
            const startY = e.clientY
            const startHeight = height
            const onMouseMove = (moveEvent: globalThis.MouseEvent) => {
              const nextHeight = Math.max(90, Math.min(520, startHeight - (moveEvent.clientY - startY)))
              onHeightChange(nextHeight)
            }
            const onMouseUp = () => {
              window.removeEventListener('mousemove', onMouseMove)
              window.removeEventListener('mouseup', onMouseUp)
            }
            window.addEventListener('mousemove', onMouseMove)
            window.addEventListener('mouseup', onMouseUp)
          }}
          className="group relative h-1 hover:h-1.5 w-full shrink-0 bg-(--ui-border-subtle)/50 hover:bg-emerald-500/80 active:bg-emerald-500 cursor-row-resize transition-all z-10"
          title="Drag to resize terminal (or double click to collapse)"
        >
          <div className="absolute inset-x-0 top-0 h-px bg-(--ui-border-subtle) group-hover:bg-emerald-400 transition-colors" />
        </div>
      )}

      <div className="flex h-8 shrink-0 items-center justify-between border-b border-(--ui-border-subtle) bg-(--ui-bg-surface) px-3">
        <div className="flex items-center gap-2">
          <TerminalIcon className="size-3.5 text-emerald-400" />
          <span className="text-xs font-semibold text-(--ui-text-primary)">{w?.terminal ?? 'Terminal'}</span>
          <span className="text-[0.625rem] text-(--ui-text-tertiary) font-mono">node-pty / local</span>
        </div>

        <Button
          aria-label={w?.toggleTerminal ?? 'Toggle Terminal'}
          className="size-5 p-0 text-(--ui-text-secondary) hover:text-(--ui-text-primary) cursor-pointer"
          onClick={onToggle}
          size="sm"
          variant="ghost"
        >
          <ChevronDown className={cn('size-3.5 transition-transform duration-200', !isOpen && 'rotate-180')} />
        </Button>
      </div>

      <TerminalFailureBanner />

      {isOpen && (
        <div
          style={{ height: `${height}px` }}
          className="relative min-h-0 w-full overflow-hidden bg-(--ui-terminal-surface-background)"
        >
          <TerminalPaneChrome />
        </div>
      )}
    </div>
  )
}
