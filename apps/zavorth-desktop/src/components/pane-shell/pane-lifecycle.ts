export type PaneLifecycle = 'visible' | 'hot-hidden' | 'parked'

export const DEFAULT_HOT_HIDDEN_PANE_CAP = 2

interface PaneLifecycleEntry {
  lifecycle: PaneLifecycle
  lastVisible: number
}

export interface PaneLifecycleState {
  clock: number
  entries: Record<string, PaneLifecycleEntry>
}

export const emptyPaneLifecycleState = (): PaneLifecycleState => ({ clock: 0, entries: {} })

interface ReconcilePaneLifecycleOptions {
  activeId: string
  hotHiddenCap?: number
  keepAlive?: (id: string) => boolean
  paneIds: readonly string[]
}

export function reconcilePaneLifecycle(
  previousState: PaneLifecycleState,
  {
    activeId,
    hotHiddenCap = DEFAULT_HOT_HIDDEN_PANE_CAP,
    keepAlive = () => false,
    paneIds
  }: ReconcilePaneLifecycleOptions
): PaneLifecycleState {
  const activePanesSet = new Set(paneIds)
  const reconciledEntries: Record<string, PaneLifecycleEntry> = {}
  let logicClock = previousState.clock

  for (let i = 0; i < paneIds.length; i += 1) {
    const pId = paneIds[i]
    const prior = previousState.entries[pId]

    if (prior) {
      reconciledEntries[pId] = { ...prior, lifecycle: 'parked' }
    }
  }

  if (activePanesSet.has(activeId)) {
    const prior = previousState.entries[activeId]

    if (!prior || prior.lifecycle !== 'visible') {
      logicClock += 1
    }

    reconciledEntries[activeId] = { lastVisible: logicClock, lifecycle: 'visible' }
  }

  const hotHiddenCandidates = paneIds
    .filter(id => id !== activeId)
    .map(id => ({ id, lastVisible: reconciledEntries[id]?.lastVisible ?? 0 }))
    .sort((a, b) => b.lastVisible - a.lastVisible)

  let retainedHotCount = 0

  for (let c = 0; c < hotHiddenCandidates.length; c += 1) {
    const { id } = hotHiddenCandidates[c]
    const shouldKeepAlive = keepAlive(id)

    if (shouldKeepAlive || retainedHotCount < hotHiddenCap) {
      const existingEntry = reconciledEntries[id]
      reconciledEntries[id] = {
        lastVisible: existingEntry?.lastVisible ?? 0,
        lifecycle: 'hot-hidden'
      }

      if (!shouldKeepAlive) {
        retainedHotCount += 1
      }
    }
  }

  return { clock: logicClock, entries: reconciledEntries }
}
