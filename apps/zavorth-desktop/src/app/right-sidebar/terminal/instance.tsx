import '@xterm/xterm/css/xterm.css'

import type { ReactElement } from 'react'

import { Button } from '@/components/ui/button'
import { KbdCombo } from '@/components/ui/kbd'
import { Loader } from '@/components/ui/loader'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

import { reportTerminalShell } from './terminals'
import { useAgentTerminal } from './use-agent-terminal'
import { useTerminalSession } from './use-terminal-session'

const TERMINAL_INSTANCE_CONTAINER_CLASS =
  'absolute inset-0 flex flex-col bg-(--ui-terminal-surface-background) px-2 pb-2 pt-0'

const TERMINAL_HOST_ELEMENT_CLASS =
  'h-full min-h-0 overflow-hidden text-(--ui-text-secondary) [&_.xterm]:h-full [&_.xterm-screen]:bg-(--ui-terminal-surface-background)! [&_.xterm-viewport]:bg-(--ui-terminal-surface-background)!'

interface TerminalInstanceProps {
  id: string
  cwd: string
  active: boolean
  onAddSelectionToChat: (text: string, label?: string) => void
  restoreCwd?: string
  reviveBuffer?: string
}

export function TerminalInstance({
  id,
  active,
  cwd,
  onAddSelectionToChat,
  restoreCwd,
  reviveBuffer
}: TerminalInstanceProps): ReactElement {
  const { t } = useI18n()

  const { addSelectionToChat, hostRef, selection, selectionStyle, status } = useTerminalSession({
    active,
    cwd,
    id,
    onAddSelectionToChat,
    onShell: detectedShell => reportTerminalShell(id, detectedShell),
    restoreCwd,
    reviveBuffer
  })

  return (
    <div
      className={cn(TERMINAL_INSTANCE_CONTAINER_CLASS, active ? 'visible' : 'invisible pointer-events-none')}
      data-terminal=""
    >
      {status === 'starting' && (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
          <Loader
            className="size-8 text-(--ui-text-tertiary)"
            pathSteps={180}
            strokeScale={0.68}
            type="spiral-search"
          />
        </div>
      )}
      {selection.trim() && (
        <div className="absolute z-50 flex items-center gap-1" style={selectionStyle ?? { right: 12, top: 8 }}>
          <Button
            className="h-6 rounded-md px-2 text-[0.68rem] shadow-md backdrop-blur-md"
            onClick={event => event.preventDefault()}
            onMouseDown={event => {
              event.preventDefault()
              event.stopPropagation()
              addSelectionToChat()
            }}
            type="button"
            variant="secondary"
          >
            {t.rightSidebar.addToChat}
            <KbdCombo className="ml-1 opacity-70" combo="mod+l" size="sm" />
          </Button>
        </div>
      )}
      <div className={TERMINAL_HOST_ELEMENT_CLASS} ref={hostRef} />
    </div>
  )
}

interface AgentTerminalInstanceProps {
  active: boolean
  id: string
  procId: string
}

export function AgentTerminalInstance({
  active,
  id,
  procId
}: AgentTerminalInstanceProps): ReactElement {
  const { hostRef } = useAgentTerminal({ active, id, procId })

  return (
    <div
      className={cn(TERMINAL_INSTANCE_CONTAINER_CLASS, active ? 'visible' : 'invisible pointer-events-none')}
      data-terminal=""
    >
      <div className={TERMINAL_HOST_ELEMENT_CLASS} ref={hostRef} />
    </div>
  )
}
