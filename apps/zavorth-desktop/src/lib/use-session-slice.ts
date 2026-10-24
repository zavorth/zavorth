import { useCallback, useRef, useSyncExternalStore } from 'react'

interface SliceStore<T> {
  get(): Record<string, T[] | undefined>
  listen(listener: () => void): () => void
}

const STATIC_EMPTY_FALLBACK: readonly never[] = []

export function useSessionSlice<T>(store: SliceStore<T>, sessionKey: string | null): T[] {
  return useSyncExternalStore(
    onStoreChange => store.listen(onStoreChange),
    () => {
      if (!sessionKey) {
        return STATIC_EMPTY_FALLBACK as unknown as T[]
      }
      return store.get()[sessionKey] ?? (STATIC_EMPTY_FALLBACK as unknown as T[])
    }
  )
}

interface ReadableStore<T> {
  get(): T
  listen(listener: () => void): () => void
}

export function useStoreSelector<TSource, TDerived>(
  store: ReadableStore<TSource>,
  projector: (state: TSource) => TDerived
): TDerived {
  const projectorRef = useRef(projector)
  projectorRef.current = projector

  const handleSubscription = useCallback(
    (onNotify: () => void) => store.listen(onNotify),
    [store]
  )

  return useSyncExternalStore(handleSubscription, () => projectorRef.current(store.get()))
}

export function useStoresSelector<TDerived>(
  storesList: readonly ReadableStore<unknown>[],
  aggregateProjector: () => TDerived
): TDerived {
  const projectorRef = useRef(aggregateProjector)
  projectorRef.current = aggregateProjector

  const cachedStoresRef = useRef(storesList)

  if (
    cachedStoresRef.current.length !== storesList.length ||
    cachedStoresRef.current.some((item, idx) => item !== storesList[idx])
  ) {
    cachedStoresRef.current = storesList
  }

  const stabilizedStores = cachedStoresRef.current

  const handleAggregateSubscription = useCallback(
    (onNotify: () => void) => {
      const unsubscribers = stabilizedStores.map(store => store.listen(onNotify))
      return () => {
        for (const unsubscribe of unsubscribers) {
          unsubscribe()
        }
      }
    },
    [stabilizedStores]
  )

  return useSyncExternalStore(handleAggregateSubscription, () => projectorRef.current())
}
