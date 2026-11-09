import type { Unstable_TriggerAdapter, Unstable_TriggerItem } from '@assistant-ui/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export interface CompletionEntry {
  readonly text: string
  readonly display?: unknown
  readonly meta?: unknown
  readonly kind?: string
  readonly group?: string
  readonly action?: string
}

export interface CompletionPayload {
  readonly items: readonly CompletionEntry[]
  readonly query: string
}

export interface LiveCompletionAdapterOptions {
  readonly enabled: boolean
  readonly debounceMs?: number
  readonly epoch?: number
  readonly fetcher: (query: string) => Promise<CompletionPayload>
  readonly isCached?: (query: string) => boolean
  readonly toItem: (entry: CompletionEntry, index: number) => Unstable_TriggerItem
}

const UNINITIALIZED_QUERY_SENTINEL = '\u0000'

export function useLiveCompletionAdapter({
  debounceMs = 60,
  enabled,
  epoch = 0,
  fetcher,
  isCached,
  toItem
}: LiveCompletionAdapterOptions): { adapter: Unstable_TriggerAdapter; loading: boolean } {
  const [internalState, setInternalState] = useState<{
    readonly query: string
    readonly items: readonly Unstable_TriggerItem[]
  }>({
    query: UNINITIALIZED_QUERY_SENTINEL,
    items: []
  })

  const [isLoading, setIsLoading] = useState(false)

  const activeTokenCounterRef = useRef(0)
  const debounceTimerRef = useRef<number | null>(null)
  const inFlightQueryRef = useRef<string | null>(null)

  const purgePendingTimer = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
  }, [])

  useEffect(() => () => purgePendingTimer(), [purgePendingTimer])

  useEffect(() => {
    if (enabled) {
      return
    }

    purgePendingTimer()
    inFlightQueryRef.current = null
    activeTokenCounterRef.current += 1
    setIsLoading(false)
    setInternalState({ query: UNINITIALIZED_QUERY_SENTINEL, items: [] })
  }, [enabled, purgePendingTimer])

  useEffect(() => {
    inFlightQueryRef.current = null
    setInternalState(prev =>
      prev.query === UNINITIALIZED_QUERY_SENTINEL
        ? prev
        : { ...prev, query: UNINITIALIZED_QUERY_SENTINEL }
    )
  }, [epoch])

  const scheduleCompletionRequest = useCallback(
    (targetQuery: string) => {
      if (!enabled) {
        return
      }

      if (inFlightQueryRef.current === targetQuery) {
        return
      }

      inFlightQueryRef.current = targetQuery
      purgePendingTimer()
      const currentToken = ++activeTokenCounterRef.current
      const answersFromMemoryCache = isCached?.(targetQuery) ?? false

      if (!answersFromMemoryCache) {
        setIsLoading(true)
      }

      const executeFetch = () => {
        debounceTimerRef.current = null

        fetcher(targetQuery)
          .then(payload => {
            if (currentToken !== activeTokenCounterRef.current) {
              return
            }

            setInternalState({
              query: payload.query,
              items: payload.items.map((entry, idx) => toItem(entry, idx))
            })
          })
          .catch(() => {
            if (currentToken !== activeTokenCounterRef.current) {
              return
            }

            setInternalState({ query: targetQuery, items: [] })
          })
          .finally(() => {
            if (currentToken === activeTokenCounterRef.current) {
              setIsLoading(false)
            }
          })
      }

      if (answersFromMemoryCache) {
        executeFetch()
      } else {
        debounceTimerRef.current = window.setTimeout(executeFetch, debounceMs)
      }
    },
    [debounceMs, enabled, fetcher, isCached, purgePendingTimer, toItem]
  )

  const triggerAdapter = useMemo<Unstable_TriggerAdapter>(
    () => ({
      categories: () => [],
      categoryItems: () => [],
      search: (incomingQuery: string) => {
        if (incomingQuery !== internalState.query) {
          scheduleCompletionRequest(incomingQuery)
        }

        return [...internalState.items]
      }
    }),
    [internalState, scheduleCompletionRequest]
  )

  return { adapter: triggerAdapter, loading: isLoading }
}
