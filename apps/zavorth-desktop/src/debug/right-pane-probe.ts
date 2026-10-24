import type { RightPanePerfEvent, RightPanePerfSnapshot } from './right-pane-events'

const RECOGNISED_EVENTS: RightPanePerfEvent[] = [
  'project-tree-render',
  'project-tree-row-render',
  'terminal-fit-active',
  'terminal-fit-hidden',
  'terminal-measure'
]

const initializeEventTallies = (): Record<RightPanePerfEvent, number> => {
  const result = {} as Record<RightPanePerfEvent, number>
  for (const name of RECOGNISED_EVENTS) {
    result[name] = 0
  }
  return result
}

if (typeof window !== 'undefined' && !window.__RIGHT_PANE_PERF__) {
  let isTrackingActive = false
  let eventCounts = initializeEventTallies()
  let eventDetailsMap: RightPanePerfSnapshot['details'] = {}
  let treeRowCounts: Record<string, number> = {}

  window.__RIGHT_PANE_PERF__ = {
    clear: () => {
      eventCounts = initializeEventTallies()
      eventDetailsMap = {}
      treeRowCounts = {}
    },
    mark: (event: RightPanePerfEvent, detail?: string) => {
      if (!isTrackingActive) {
        return
      }

      eventCounts[event] = (eventCounts[event] ?? 0) + 1

      if (detail) {
        let detailsForEvent = eventDetailsMap[event]
        if (!detailsForEvent) {
          detailsForEvent = {}
          eventDetailsMap[event] = detailsForEvent
        }
        detailsForEvent[detail] = (detailsForEvent[detail] ?? 0) + 1

        if (event === 'project-tree-row-render') {
          treeRowCounts[detail] = (treeRowCounts[detail] ?? 0) + 1
        }
      }
    },
    snapshot: (): RightPanePerfSnapshot => ({
      counts: { ...eventCounts },
      details: Object.fromEntries(
        Object.entries(eventDetailsMap).map(([key, val]) => [key, { ...(val ?? {}) }])
      ),
      rows: { ...treeRowCounts }
    }),
    start: () => {
      eventCounts = initializeEventTallies()
      eventDetailsMap = {}
      treeRowCounts = {}
      isTrackingActive = true
    },
    stop: () => {
      isTrackingActive = false
    }
  }
}
