import { useCallback, useSyncExternalStore } from 'react'
import { registry } from '../registry'
import type { Contribution } from '../types'

export function useContributions(area: string): readonly Contribution[] {
  const subscribeToArea = useCallback(
    (onChange: () => void) => registry.subscribeArea(area, onChange),
    [area]
  )
  const getAreaSnapshot = useCallback(() => registry.getArea(area), [area])

  return useSyncExternalStore(subscribeToArea, getAreaSnapshot, getAreaSnapshot)
}
