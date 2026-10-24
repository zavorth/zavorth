import { type MutableRefObject, useCallback, useEffect } from 'react'

import { $currentCwd, setContextSuggestions } from '@/store/session'

import type { ContextSuggestion } from '../../types'

interface ContextSuggestionsOptions {
  activeSessionId: string | null
  activeSessionIdRef: MutableRefObject<string | null>
  currentCwd: string
  gatewayState: string | undefined
  requestGateway: <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>
}

export function useContextSuggestions({
  activeSessionId,
  activeSessionIdRef,
  currentCwd,
  gatewayState,
  requestGateway
}: ContextSuggestionsOptions): void {
  const refreshSuggestions = useCallback(async () => {
    if (!activeSessionId) {
      setContextSuggestions([])
      return
    }

    const boundSessionId = activeSessionId
    const targetWorkingDir = currentCwd || ''

    const isStillActiveSession = () =>
      activeSessionIdRef.current === boundSessionId && $currentCwd.get() === targetWorkingDir

    try {
      const response = await requestGateway<{ items?: ContextSuggestion[] }>('complete.path', {
        session_id: boundSessionId,
        word: '@file:',
        cwd: targetWorkingDir || undefined
      })

      if (isStillActiveSession()) {
        const validSuggestions = (response.items || []).filter(item => Boolean(item.text))
        setContextSuggestions(validSuggestions)
      }
    } catch {
      if (isStillActiveSession()) {
        setContextSuggestions([])
      }
    }
  }, [activeSessionId, activeSessionIdRef, currentCwd, requestGateway])

  useEffect(() => {
    if (gatewayState === 'open' && activeSessionId) {
      void refreshSuggestions()
    }
  }, [activeSessionId, gatewayState, refreshSuggestions])
}
