import { useEffect } from 'react'

import { useSessionSlice } from '@/lib/use-session-slice'
import { setComposerActions } from '@/store/composer-actions'
import { $todosBySession } from '@/store/todos'

import { type ComposerMicroActionContext, useComposerMicroActionProviders } from '../contrib'

export function useComposerMicroActions(sessionId: null | string, busy: boolean) {
  const sessionTodos = useSessionSlice($todosBySession, sessionId)
  const registeredActionProviders = useComposerMicroActionProviders()

  useEffect(() => {
    if (!sessionId) {
      return
    }

    const actionContext: ComposerMicroActionContext = { busy, sessionId, todos: sessionTodos }

    setComposerActions(
      sessionId,
      registeredActionProviders.flatMap(provider => {
        try {
          return provider.resolve(actionContext) ?? []
        } catch {
          return []
        }
      })
    )
  }, [busy, registeredActionProviders, sessionId, sessionTodos])

  useEffect(() => (sessionId ? () => setComposerActions(sessionId, []) : undefined), [sessionId])
}
