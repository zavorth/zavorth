import { useStore } from '@nanostores/react'
import type { ReactElement } from 'react'

import { TerminalSlot } from './persistent'
import { TerminalRail } from './rail'
import { $terminals } from './terminals'

export function TerminalPaneChrome(): ReactElement {
  const terminalList = useStore($terminals)

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <TerminalSlot />
      </div>
      {terminalList.length > 0 && <TerminalRail />}
    </div>
  )
}
