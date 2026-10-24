import { memo, useState } from 'react'

import { composerFloatingPill } from '@/components/chat/composer-dock'
import { Codicon } from '@/components/ui/codicon'
import { useSessionSlice } from '@/lib/use-session-slice'
import { cn } from '@/lib/utils'
import { $composerActionsBySession, type ComposerAction } from '@/store/composer-actions'
import { notifyError } from '@/store/notifications'

const PILL = cn(
  composerFloatingPill,
  'max-w-56',
  'disabled:cursor-default disabled:opacity-50 disabled:hover:bg-(--composer-fill)',
  'focus-visible:bg-(--chrome-action-hover) focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-[0.1875rem] focus-visible:ring-ring/50'
)

export const ActionBadges = memo(function ActionBadges({ sessionId }: { sessionId: string | null }) {
  const sessionActionList = useSessionSlice($composerActionsBySession, sessionId)
  const [inFlightActionId, setInFlightActionId] = useState<string | null>(null)

  const executeAction = async (action: ComposerAction) => {
    if (inFlightActionId || !sessionId) {
      return
    }

    setInFlightActionId(action.id)

    try {
      await action.run(sessionId)
    } catch (err) {
      notifyError(err, action.label)
    } finally {
      setInFlightActionId(null)
    }
  }

  return sessionActionList.map(action => {
    const isActionRunning = inFlightActionId === action.id
    const resolvedGlyph = isActionRunning ? 'loading' : action.icon

    return (
      <button
        className={PILL}
        disabled={action.disabled || Boolean(inFlightActionId)}
        key={action.id}
        onClick={() => void executeAction(action)}
        type="button"
      >
        {resolvedGlyph && (
          <Codicon className="shrink-0 opacity-70" name={resolvedGlyph} size="0.75rem" spinning={isActionRunning} />
        )}
        <span className="truncate">{action.label}</span>
      </button>
    )
  })
})
