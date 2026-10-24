import { useStore } from '@nanostores/react'
import { useEffect } from 'react'

import { $gatewayState } from '@/store/session'
import { knownOwnerForSession, requestForOwnedSession } from '@/store/session-states'
import { $subagentsBySession, reconcileSubagentSnapshot, type SubagentPayload } from '@/store/subagents'

export const rejectUnownedSubagentRequest = async <T>(): Promise<T> => {
  throw new Error('Subagent owner unavailable')
}

export function useSubagentSnapshot(sessionId: string | null): void {
  const gatewayState = useStore($gatewayState)

  useEffect(() => {
    if (!sessionId) {
      return
    }

    let isTerminated = false
    let isRequestInProgress = false
    let failureCount = 0

    const syncSubagents = async () => {
      if (isTerminated || isRequestInProgress || failureCount >= 3) {
        return
      }

      isRequestInProgress = true
      const previousState = $subagentsBySession.get()[sessionId]
      const ownerSnapshot = JSON.stringify(knownOwnerForSession(sessionId))

      try {
        const payload = await requestForOwnedSession<{ subagents: SubagentPayload[] }>(
          sessionId,
          rejectUnownedSubagentRequest,
          'subagent.list',
          { session_id: sessionId }
        )

        if (
          !isTerminated &&
          ownerSnapshot === JSON.stringify(knownOwnerForSession(sessionId)) &&
          previousState === $subagentsBySession.get()[sessionId] &&
          Array.isArray(payload.subagents)
        ) {
          reconcileSubagentSnapshot(sessionId, payload.subagents)
        }

        failureCount = 0
      } catch {
        failureCount++
      } finally {
        isRequestInProgress = false
      }
    }

    void syncSubagents()
    const pollingHandle = window.setInterval(() => void syncSubagents(), 5000)

    const handleWindowFocus = () => {
      failureCount = 0
      void syncSubagents()
    }

    window.addEventListener('focus', handleWindowFocus)

    return () => {
      isTerminated = true
      window.clearInterval(pollingHandle)
      window.removeEventListener('focus', handleWindowFocus)
    }
  }, [sessionId, gatewayState])
}
