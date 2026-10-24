import {
  didFiberRender,
  type Fiber,
  getDisplayName,
  instrument,
  isCompositeFiber,
  traverseRenderedFibers
} from 'bippy'

export interface RenderRecord {
  renders: number
  propsChanged: number
  stateChanged: number
  contextChanged: number
  wasted: number
  totalMs: number
}

const renderRegistry = new Map<string, RenderRecord>()
let totalCommitCount = 0
let isRecordingActive = false

let targetComponentToExplain: string | null = null
const cascadeOriginCounts = new Map<string, number>()

const createEmptyRecord = (): RenderRecord => ({
  contextChanged: 0,
  propsChanged: 0,
  renders: 0,
  stateChanged: 0,
  totalMs: 0,
  wasted: 0
})

function checkPropsChanged(fiber: Fiber): boolean {
  const previousProps = fiber.alternate?.memoizedProps as Record<string, unknown> | null | undefined
  const nextProps = fiber.memoizedProps as Record<string, unknown> | null | undefined

  if (!previousProps || !nextProps) {
    return false
  }

  for (const key of Object.keys(nextProps)) {
    if (!Object.is(previousProps[key], nextProps[key])) {
      return true
    }
  }

  return Object.keys(previousProps).length !== Object.keys(nextProps).length
}

function extractChangedHookIndices(fiber: Fiber): number[] {
  let nextNode: Fiber['memoizedState'] | null | undefined = fiber.memoizedState
  let previousNode: Fiber['memoizedState'] | null | undefined = fiber.alternate?.memoizedState
  const changedIndices: number[] = []
  let index = 0

  while (nextNode && previousNode) {
    if (!Object.is(nextNode.memoizedState, previousNode.memoizedState)) {
      changedIndices.push(index)
    }
    nextNode = nextNode.next
    previousNode = previousNode.next
    index += 1
  }

  return changedIndices
}

function checkStateChanged(fiber: Fiber): boolean {
  return extractChangedHookIndices(fiber).length > 0
}

function extractChangedPropNames(fiber: Fiber): string[] {
  const previousProps = fiber.alternate?.memoizedProps as Record<string, unknown> | null | undefined
  const nextProps = fiber.memoizedProps as Record<string, unknown> | null | undefined

  if (!previousProps || !nextProps) {
    return []
  }

  const keys: string[] = []
  for (const key of Object.keys(nextProps)) {
    if (!Object.is(previousProps[key], nextProps[key])) {
      keys.push(key)
    }
  }

  return keys
}

function checkContextChanged(fiber: Fiber): boolean {
  let dependency = fiber.dependencies?.firstContext

  while (dependency) {
    const ctx = dependency.context as { _currentValue?: unknown } | undefined
    if (ctx && 'memoizedValue' in dependency && !Object.is(dependency.memoizedValue, ctx._currentValue)) {
      return true
    }
    dependency = dependency.next
  }

  return false
}

function processRenderedFiber(fiber: Fiber): void {
  const componentName = getDisplayName(fiber)
  if (!componentName) {
    return
  }

  const record = renderRegistry.get(componentName) ?? createEmptyRecord()
  const hasPropsDelta = checkPropsChanged(fiber)
  const hasStateDelta = checkStateChanged(fiber)
  const hasContextDelta = checkContextChanged(fiber)

  record.renders += 1
  record.totalMs += fiber.actualDuration ?? 0

  if (hasPropsDelta) {
    record.propsChanged += 1
  }
  if (hasStateDelta) {
    record.stateChanged += 1
  }
  if (hasContextDelta) {
    record.contextChanged += 1
  }

  if (!hasPropsDelta && !hasStateDelta && !hasContextDelta) {
    record.wasted += 1

    if (targetComponentToExplain && componentName === targetComponentToExplain) {
      let originFiber: Fiber = fiber
      let cursor = fiber.return
      let depthCounter = 0

      while (cursor && depthCounter < 80) {
        if (isCompositeFiber(cursor) && didFiberRender(cursor)) {
          originFiber = cursor
        }
        cursor = cursor.return
        depthCounter += 1
      }

      const originName = getDisplayName(originFiber) ?? '?'
      const nonChildPropChanges = extractChangedPropNames(originFiber).filter(prop => prop !== 'children')

      const reason =
        originFiber === fiber
          ? 'self'
          : checkStateChanged(originFiber)
            ? `state (hooks #${extractChangedHookIndices(originFiber).slice(0, 5).join(',#')})`
            : nonChildPropChanges.length > 0
              ? `props: ${nonChildPropChanges.slice(0, 4).join(',')}`
              : checkContextChanged(originFiber)
                ? 'context'
                : extractChangedPropNames(originFiber).length > 0
                  ? 'children only'
                  : 'no visible change (external store?)'

      const causeKey = `${originName} (${reason})`
      cascadeOriginCounts.set(causeKey, (cascadeOriginCounts.get(causeKey) ?? 0) + 1)
    }
  }

  renderRegistry.set(componentName, record)
}

function buildRenderSummary(limit = 40): Array<RenderRecord & { name: string }> {
  return [...renderRegistry.entries()]
    .map(([name, stats]) => ({ name, ...stats, totalMs: Math.round(stats.totalMs * 100) / 100 }))
    .sort((a, b) => b.wasted - a.wasted || b.renders - a.renders)
    .slice(0, limit)
}

declare global {
  interface Window {
    __RENDER_COUNTS__?: {
      counts: Map<string, RenderRecord>
      commits: () => number
      clear: () => void
      start: () => void
      stop: () => void
      recording: () => boolean
      report: (limit?: number) => Array<RenderRecord & { name: string }>
      get: (name: string) => RenderRecord | undefined
      explain: (name?: null | string) => Record<string, number> | string
    }
  }
}

if (typeof window !== 'undefined' && !window.__RENDER_COUNTS__) {
  instrument({
    onCommitFiberRoot(_id, root) {
      if (!isRecordingActive) {
        return
      }

      totalCommitCount += 1
      traverseRenderedFibers(root, fiber => {
        if (isCompositeFiber(fiber) && didFiberRender(fiber)) {
          processRenderedFiber(fiber)
        }
      })
    }
  })

  window.__RENDER_COUNTS__ = {
    clear: () => {
      renderRegistry.clear()
      totalCommitCount = 0
    },
    commits: () => totalCommitCount,
    counts: renderRegistry,
    explain: name => {
      if (name !== undefined) {
        targetComponentToExplain = name
        cascadeOriginCounts.clear()

        if (name && !isRecordingActive) {
          isRecordingActive = true
        }

        return name ? `explaining ${name} — interact, then call explain() to read` : 'explain off'
      }

      return Object.fromEntries([...cascadeOriginCounts.entries()].sort((a, b) => b[1] - a[1]))
    },
    get: name => renderRegistry.get(name),
    recording: () => isRecordingActive,
    report: buildRenderSummary,
    start: () => {
      renderRegistry.clear()
      totalCommitCount = 0
      isRecordingActive = true
    },
    stop: () => {
      isRecordingActive = false
    }
  }
}
