import { onNotify, type Store } from 'nanostores'

export interface AtomChurn {
  notifies: number
  wasted: number
  peakListeners: number
  fanout: number
}

const observedChurn = new Map<string, AtomChurn>()
const teardownCallbacks: Array<() => void> = []
let isRecordingActive = false

const createBlankChurn = (): AtomChurn => ({ fanout: 0, notifies: 0, peakListeners: 0, wasted: 0 })

function deepStructuralEqual(first: unknown, second: unknown, currentDepth = 0): boolean {
  if (Object.is(first, second)) {
    return true
  }

  if (
    currentDepth > 3 ||
    typeof first !== 'object' ||
    typeof second !== 'object' ||
    first === null ||
    second === null
  ) {
    return false
  }

  if (Array.isArray(first) !== Array.isArray(second)) {
    return false
  }

  const keysA = Object.keys(first as object)
  const keysB = Object.keys(second as object)

  if (keysA.length !== keysB.length) {
    return false
  }

  return keysA.every(key =>
    deepStructuralEqual(
      (first as Record<string, unknown>)[key],
      (second as Record<string, unknown>)[key],
      currentDepth + 1
    )
  )
}

export function watchAtom(atomName: string, storeInstance: Store): () => void {
  const unsubscribe = onNotify(storeInstance, ({ oldValue }) => {
    if (!isRecordingActive) {
      return
    }

    const record = observedChurn.get(atomName) ?? createBlankChurn()
    const currentListeners = (storeInstance as unknown as { lc?: number }).lc ?? 0
    const nextValue = (storeInstance as unknown as { value?: unknown }).value

    record.notifies += 1
    record.fanout += currentListeners
    record.peakListeners = Math.max(record.peakListeners, currentListeners)

    if (deepStructuralEqual(oldValue, nextValue)) {
      record.wasted += 1
    }

    observedChurn.set(atomName, record)
  })

  teardownCallbacks.push(unsubscribe)
  return unsubscribe
}

function generateChurnReport(limit = 40): Array<AtomChurn & { name: string }> {
  return [...observedChurn.entries()]
    .map(([name, data]) => ({ name, ...data }))
    .sort((a, b) => b.wasted - a.wasted || b.fanout - a.fanout)
    .slice(0, limit)
}

declare global {
  interface Window {
    __ATOM_CHURN__?: {
      churn: Map<string, AtomChurn>
      clear: () => void
      start: () => void
      stop: () => void
      recording: () => boolean
      report: (limit?: number) => Array<AtomChurn & { name: string }>
      get: (name: string) => AtomChurn | undefined
      watched: () => string[]
    }
  }
}

if (typeof window !== 'undefined' && !window.__ATOM_CHURN__) {
  window.__ATOM_CHURN__ = {
    churn: observedChurn,
    clear: () => observedChurn.clear(),
    get: (name: string) => observedChurn.get(name),
    recording: () => isRecordingActive,
    report: generateChurnReport,
    start: () => {
      observedChurn.clear()
      isRecordingActive = true
    },
    stop: () => {
      isRecordingActive = false
    },
    watched: () => [...observedChurn.keys()]
  }
}
