import { useEffect, useState, type ReactElement } from 'react'

import { useI18n } from '@/i18n'
import { knownOwnerForSession, requestForOwnedSession } from '@/store/session-states'

import { rejectUnownedSubagentRequest } from './use-subagent-snapshot'

interface SubagentTailBuffer {
  available: boolean
  text: string
  truncated: boolean
}

export function SubagentTranscript({
  sessionId,
  subagentId
}: {
  sessionId: string
  subagentId: string
}): ReactElement {
  const { t } = useI18n()
  const agentTranslations = t.agents
  const [tailState, setTailState] = useState<SubagentTailBuffer | null>(null)

  useEffect(() => {
    let isCancelled = false
    let isFetching = false
    const boundOwnerKey = JSON.stringify(knownOwnerForSession(sessionId))

    const pollSubagentLog = async () => {
      if (isFetching || document.visibilityState === 'hidden') {
        return
      }

      isFetching = true

      try {
        const streamData = await requestForOwnedSession<SubagentTailBuffer>(
          sessionId,
          rejectUnownedSubagentRequest,
          'subagent.tail',
          { session_id: sessionId, subagent_id: subagentId }
        )

        if (!isCancelled && boundOwnerKey === JSON.stringify(knownOwnerForSession(sessionId))) {
          setTailState({
            available: streamData.available,
            text: typeof streamData.text === 'string' ? streamData.text.slice(-16384) : '',
            truncated: streamData.truncated
          })
        }
      } catch {
        if (!isCancelled) {
          setTailState({ available: false, text: '', truncated: false })
        }
      } finally {
        isFetching = false
      }
    }

    void pollSubagentLog()
    const pollingInterval = window.setInterval(() => void pollSubagentLog(), 2000)

    return () => {
      isCancelled = true
      window.clearInterval(pollingInterval)
    }
  }, [sessionId, subagentId])

  return (
    <section className="mt-2 text-xs" data-slot="subagent-transcript">
      <h4 className="text-(--ui-text-secondary)">{agentTranslations.extendedTranscript}</h4>
      {tailState?.truncated && (
        <p className="text-(--ui-text-tertiary)">{agentTranslations.transcriptTruncated}</p>
      )}
      {tailState?.available ? (
        <pre className="max-h-[30vh] overflow-auto overscroll-y-auto whitespace-pre-wrap break-words font-mono text-[0.68rem]">
          {tailState.text}
        </pre>
      ) : (
        <p className="text-(--ui-text-tertiary)">
          {tailState ? agentTranslations.transcriptUnavailable : agentTranslations.waitingActivity}
        </p>
      )}
    </section>
  )
}
