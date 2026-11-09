import { useStore } from '@nanostores/react'
import { useEffect, type ReactElement } from 'react'
import { $backgroundStatusBySession } from '@/store/composer-status'
import { seedAgentTerminalCommand, syncAgentTerminalSnapshot } from './agent-terminal-stream'
import { setActiveTerminalId } from './buffer'
import { AgentTerminalInstance, TerminalInstance } from './instance'
import { $activeTerminalId, $terminals, ensureAgentTerminal } from './terminals'

export interface TerminalWorkspaceProps {
  onAddSelectionToChat: (text: string, label?: string) => void
}

export function TerminalWorkspace({
  onAddSelectionToChat
}: TerminalWorkspaceProps): ReactElement {
  const terminalList = useStore($terminals)
  const currentActiveId = useStore($activeTerminalId)
  const backgroundProcessMap = useStore($backgroundStatusBySession)

  useEffect(() => {
    const unsubscribe = $activeTerminalId.subscribe(setActiveTerminalId)
    return () => {
      unsubscribe()
      setActiveTerminalId(null)
    }
  }, [])

  useEffect(() => {
    for (const processList of Object.values(backgroundProcessMap)) {
      for (const item of processList) {
        ensureAgentTerminal(item.id, item.title)
        seedAgentTerminalCommand(item.id, item.title)
        syncAgentTerminalSnapshot(item.id, item.output ?? '')
      }
    }
  }, [backgroundProcessMap])

  return (
    <>
      {terminalList.map(term =>
        term.kind === 'agent' ? (
          <AgentTerminalInstance
            active={term.id === currentActiveId}
            id={term.id}
            key={term.id}
            procId={term.procId!}
          />
        ) : (
          <TerminalInstance
            active={term.id === currentActiveId}
            cwd={term.cwd}
            id={term.id}
            key={term.id}
            onAddSelectionToChat={onAddSelectionToChat}
            restoreCwd={term.restoreCwd}
            reviveBuffer={term.reviveBuffer}
          />
        )
      )}
    </>
  )
}
