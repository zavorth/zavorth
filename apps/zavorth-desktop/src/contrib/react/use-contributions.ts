import { useCallback, useSyncExternalStore } from 'react'

import { registry } from '../registry'
import type { Contribution } from '../types'

export function useContributions(area: string): readonly Contribution[] {
  const subscribeToArea = useCallback(
    (onStoreChange: () => void) => registry.subscribeArea(area, onStoreChange),
    [area]
  )

  const readAreaSnapshot = useCallback(() => registry.getArea(area), [area])

  return useSyncExternalStore(subscribeToArea, readAreaSnapshot, readAreaSnapshot)
}
