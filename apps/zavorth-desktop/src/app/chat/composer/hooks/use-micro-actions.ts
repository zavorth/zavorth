import { useEffect } from 'react'

import { useSessionSlice } from '@/lib/use-session-slice'
import { setComposerActions } from '@/store/composer-actions'
import { $todosBySession } from '@/store/todos'

import { type ComposerMicroActionContext, useComposerMicroActionProviders } from '../contrib'

export function useComposerMicroActions(sessionId: string | null, busy: boolean) {
  const currentTodos = useSessionSlice($todosBySession, sessionId)
  const registeredProviders = useComposerMicroActionProviders()

  useEffect(() => {
    if (!sessionId) {
      return
    }

    const contextPayload: ComposerMicroActionContext = { busy, sessionId, todos: currentTodos }

    setComposerActions(
      sessionId,
      registeredProviders.flatMap(provider => {
        try {
          return provider.resolve(contextPayload) ?? []
        } catch {
          return []
        }
      })
    )
  }, [busy, registeredProviders, sessionId, currentTodos])

  useEffect(() => (sessionId ? () => setComposerActions(sessionId, []) : undefined), [sessionId])
}
