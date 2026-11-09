import { useCallback, useRef, useSyncExternalStore } from 'react'

export interface SliceStoreAdapter<TItem> {
  get(): Record<string, TItem[] | undefined>
  listen(listener: () => void): () => void
}

export interface ObservableStore<TState> {
  get(): TState
  listen(listener: () => void): () => void
}

const STATIC_EMPTY_SLICE: readonly never[] = Object.freeze([])

export function useSessionSlice<TItem>(
  store: SliceStoreAdapter<TItem>,
  sessionKey: string | null
): TItem[] {
  const subscribe = useCallback(
    (notify: () => void) => store.listen(notify),
    [store]
  )

  const getSnapshot = useCallback((): TItem[] => {
    if (!sessionKey) {
      return STATIC_EMPTY_SLICE as unknown as TItem[]
    }
    const currentMap = store.get()
    return currentMap[sessionKey] ?? (STATIC_EMPTY_SLICE as unknown as TItem[])
  }, [store, sessionKey])

  return useSyncExternalStore(subscribe, getSnapshot)
}

export function useStoreSelector<TSource, TDerived>(
  store: ObservableStore<TSource>,
  project: (source: TSource) => TDerived
): TDerived {
  const projectRef = useRef(project)
  projectRef.current = project

  const subscribe = useCallback(
    (notify: () => void) => store.listen(notify),
    [store]
  )

  const getSnapshot = useCallback(
    () => projectRef.current(store.get()),
    [store]
  )

  return useSyncExternalStore(subscribe, getSnapshot)
}

export function useStoresSelector<TDerived>(
  stores: readonly ObservableStore<unknown>[],
  project: () => TDerived
): TDerived {
  const projectRef = useRef(project)
  projectRef.current = project

  const storesRef = useRef(stores)
  const isLengthChanged = storesRef.current.length !== stores.length
  const isElementsChanged = isLengthChanged || storesRef.current.some((store, idx) => store !== stores[idx])

  if (isElementsChanged) {
    storesRef.current = stores
  }

  const stableStores = storesRef.current

  const subscribe = useCallback(
    (notify: () => void) => {
      const unsubscribers = stableStores.map(store => store.listen(notify))
      return () => {
        for (const unbind of unsubscribers) {
          unbind()
        }
      }
    },
    [stableStores]
  )

  const getSnapshot = useCallback(() => projectRef.current(), [])

  return useSyncExternalStore(subscribe, getSnapshot)
}
