import type { Unstable_TriggerAdapter, Unstable_TriggerItem } from '@assistant-ui/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export interface CompletionEntry {
  action?: string
  display?: unknown
  group?: string
  kind?: string
  meta?: unknown
  text: string
}

export interface CompletionPayload {
  items: CompletionEntry[]
  query: string
}

const EMPTY_QUERY = '\u0000'

export function useLiveCompletionAdapter(options: {
  debounceMs?: number
  enabled: boolean
  epoch?: number
  fetcher: (query: string) => Promise<CompletionPayload>
  isCached?: (query: string) => boolean
  toItem: (entry: CompletionEntry, index: number) => Unstable_TriggerItem
}): { adapter: Unstable_TriggerAdapter; loading: boolean } {
  const { debounceMs = 60, enabled, epoch = 0, fetcher, isCached, toItem } = options

  const [state, setState] = useState<{ items: Unstable_TriggerItem[]; query: string }>({
    items: [],
    query: EMPTY_QUERY
  })

  const [isLoading, setIsLoading] = useState(false)

  const activeTokenRef = useRef(0)
  const timerHandleRef = useRef<number | null>(null)
  const pendingQueryStringRef = useRef<string | null>(null)

  const cancelActiveTimer = useCallback(() => {
    if (timerHandleRef.current !== null) {
      window.clearTimeout(timerHandleRef.current)
      timerHandleRef.current = null
    }
  }, [])

  useEffect(() => () => cancelActiveTimer(), [cancelActiveTimer])

  useEffect(() => {
    if (enabled) {
      return
    }

    cancelActiveTimer()
    pendingQueryStringRef.current = null
    activeTokenRef.current += 1
    setIsLoading(false)
    setState({ items: [], query: EMPTY_QUERY })
  }, [cancelActiveTimer, enabled])

  useEffect(() => {
    pendingQueryStringRef.current = null
    setState(current => (current.query === EMPTY_QUERY ? current : { ...current, query: EMPTY_QUERY }))
  }, [epoch])

  const scheduleQueryFetch = useCallback(
    (query: string) => {
      if (!enabled) {
        return
      }

      if (pendingQueryStringRef.current === query) {
        return
      }

      pendingQueryStringRef.current = query
      cancelActiveTimer()
      const requestToken = ++activeTokenRef.current
      const hasCachedResult = isCached?.(query) ?? false

      if (!hasCachedResult) {
        setIsLoading(true)
      }

      const executeFetch = () => {
        timerHandleRef.current = null

        fetcher(query)
          .then(payload => {
            if (requestToken !== activeTokenRef.current) {
              return
            }

            setState({
              items: payload.items.map((entry, index) => toItem(entry, index)),
              query: payload.query
            })
          })
          .catch(() => {
            if (requestToken !== activeTokenRef.current) {
              return
            }

            setState({ items: [], query })
          })
          .finally(() => {
            if (requestToken === activeTokenRef.current) {
              setIsLoading(false)
            }
          })
      }

      hasCachedResult ? executeFetch() : (timerHandleRef.current = window.setTimeout(executeFetch, debounceMs))
    },
    [cancelActiveTimer, debounceMs, enabled, fetcher, isCached, toItem]
  )

  const triggerAdapter = useMemo<Unstable_TriggerAdapter>(
    () => ({
      categories: () => [],
      categoryItems: () => [],
      search: (query: string) => {
        if (query !== state.query) {
          scheduleQueryFetch(query)
        }

        return state.items
      }
    }),
    [scheduleQueryFetch, state]
  )

  return { adapter: triggerAdapter, loading: isLoading }
}
