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

    const currentSessionId = activeSessionId
    const targetCwd = currentCwd || ''

    const isSessionConsistent = () =>
      activeSessionIdRef.current === currentSessionId && $currentCwd.get() === targetCwd

    try {
      const response = await requestGateway<{ items?: ContextSuggestion[] }>('complete.path', {
        cwd: targetCwd || undefined,
        session_id: currentSessionId,
        word: '@file:'
      })

      if (isSessionConsistent()) {
        setContextSuggestions((response.items || []).filter(item => Boolean(item.text)))
      }
    } catch {
      if (isSessionConsistent()) {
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
