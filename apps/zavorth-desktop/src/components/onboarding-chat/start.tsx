import { useStore } from '@nanostores/react'
import { computed } from 'nanostores'
import { useMemo } from 'react'

import { requestComposerSubmit } from '@/app/chat/composer/focus'
import { useSessionView } from '@/app/chat/session-view'
import { isFirstBuildSession } from '@/app/contrib/handoff-receipt'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { latestConnectorPart } from '@/lib/connector-tools'
import { canStartWithConnections } from '@/lib/first-build-start'
import { $firstBuildConnections, startFirstBuild } from '@/store/first-build-connectors'

export function OnboardingStart() {
  const { t } = useI18n()
  const sessionView = useSessionView()
  const activeSessionId = useStore(sessionView.$storedId)
  const $latestPart = useMemo(() => computed(sessionView.$messages, latestConnectorPart), [sessionView.$messages])
  const latestMessagePart = useStore($latestPart)
  const allConnections = useStore($firstBuildConnections, { keys: [activeSessionId ?? ''] })
  const connectionState = activeSessionId ? allConnections[activeSessionId] : undefined

  if (
    !activeSessionId ||
    !isFirstBuildSession(activeSessionId) ||
    !connectionState ||
    connectionState.started ||
    latestMessagePart?.type !== 'tool-call' ||
    connectionState.toolCallId !== latestMessagePart.toolCallId ||
    !canStartWithConnections(latestMessagePart)
  ) {
    return null
  }

  const establishedCount = connectionState.rows.filter(row => row.phase === 'connected').length

  return (
    <Button
      onClick={() =>
        startFirstBuild(activeSessionId, messageText =>
          requestComposerSubmit(messageText, {
            target: sessionView.kind === 'tile' ? `tile:${activeSessionId}` : 'main'
          })
        )
      }
      size="xs"
      variant="secondary"
    >
      {establishedCount ? t.connectors.startWith(establishedCount) : t.connectors.startWithout}
    </Button>
  )
}
