export type PaneLifecycle = 'visible' | 'hot-hidden' | 'parked'

export const DEFAULT_HOT_HIDDEN_PANE_CAP = 2

export interface PaneLifecycleEntry {
  lifecycle: PaneLifecycle
  lastVisible: number
}

export interface PaneLifecycleState {
  clock: number
  entries: Record<string, PaneLifecycleEntry>
}

export const emptyPaneLifecycleState = (): PaneLifecycleState => ({
  clock: 0,
  entries: {}
})

export interface ReconcilePaneLifecycleOptions {
  activeId: string
  hotHiddenCap?: number
  keepAlive?: (id: string) => boolean
  paneIds: readonly string[]
}

export class ZoneLifecycleReconciliationService {
  public static reconcile(
    previous: PaneLifecycleState,
    options: ReconcilePaneLifecycleOptions
  ): PaneLifecycleState {
    const {
      activeId,
      hotHiddenCap = DEFAULT_HOT_HIDDEN_PANE_CAP,
      keepAlive = () => false,
      paneIds
    } = options

    const activeSet = new Set(paneIds)
    const nextEntries: Record<string, PaneLifecycleEntry> = {}
    let clock = previous.clock

    for (const id of paneIds) {
      const prior = previous.entries[id]
      if (prior) {
        nextEntries[id] = { ...prior, lifecycle: 'parked' }
      }
    }

    if (activeSet.has(activeId)) {
      const prior = previous.entries[activeId]
      if (!prior || prior.lifecycle !== 'visible') {
        clock += 1
      }
      nextEntries[activeId] = { lifecycle: 'visible', lastVisible: clock }
    }

    const inactivePaneIds = paneIds
      .filter(id => id !== activeId && nextEntries[id])
      .sort((a, b) => nextEntries[b].lastVisible - nextEntries[a].lastVisible)

    for (const id of inactivePaneIds.filter(keepAlive)) {
      nextEntries[id] = { ...nextEntries[id], lifecycle: 'hot-hidden' }
    }

    const unexemptPanes = inactivePaneIds.filter(id => !keepAlive(id))
    const allowedHotCount = Math.max(0, hotHiddenCap)
    for (const id of unexemptPanes.slice(0, allowedHotCount)) {
      nextEntries[id] = { ...nextEntries[id], lifecycle: 'hot-hidden' }
    }

    return { clock, entries: nextEntries }
  }
}

export function reconcilePaneLifecycle(
  previous: PaneLifecycleState,
  options: ReconcilePaneLifecycleOptions
): PaneLifecycleState {
  return ZoneLifecycleReconciliationService.reconcile(previous, options)
}
