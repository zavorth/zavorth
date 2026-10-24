interface Sample {
  kind: string
  ms: number
  frames: number
  fps: number
  p95: number
  worst: number
  slow33: number
  commits: number
  top: Array<{ name: string; renders: number; wasted: number; totalMs: number }>
  longFrames: LongFrame[]
}

interface LongFrame {
  ms: number
  styleMs: number
  blockingMs: number
  scripts: Array<{ invoker: string; ms: number; src: string }>
}

const RESIZE_HANDLE_QUERY =
  '[role="separator"], [data-slot="pane-resize-handle"], [class*="cursor-col-resize"], [class*="cursor-row-resize"]'

const TEXT_INPUT_QUERY = '[contenteditable="true"], textarea, input[type="text"]'

const IDLE_COOLDOWN_MS = 350
const MINIMUM_FRAME_COUNT = 6

let isWatchingEvents = false

let activeSession: {
  kind: string
  startedAt: number
  frames: number[]
  last: number
  raf: number
  endTimer: ReturnType<typeof setTimeout> | null
} | null = null

let mostRecentReport: Sample | null = null
let observedLongFrames: LongFrame[] = []

const performanceLongFrameObserver =
  typeof PerformanceObserver !== 'undefined' &&
  PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')
    ? new PerformanceObserver(entryList => {
        if (!activeSession) {
          return
        }

        for (const rawEntry of entryList.getEntries()) {
          const entry = rawEntry as PerformanceEntry & {
            blockingDuration?: number
            styleAndLayoutStart?: number
            renderStart?: number
            scripts?: Array<{
              duration: number
              invoker?: string
              invokerType?: string
              sourceURL?: string
              sourceFunctionName?: string
            }>
          }

          observedLongFrames.push({
            blockingMs: Math.round(entry.blockingDuration ?? 0),
            ms: Math.round(entry.duration),
            scripts: (entry.scripts ?? [])
              .filter(script => script.duration >= 5)
              .map(script => ({
                invoker: `${script.invokerType ?? ''}:${script.invoker ?? script.sourceFunctionName ?? '?'}`,
                ms: Math.round(script.duration),
                src: (script.sourceURL ?? '').split('/').pop() ?? ''
              })),
            styleMs: entry.styleAndLayoutStart
              ? Math.round(entry.startTime + entry.duration - entry.styleAndLayoutStart)
              : 0
          })
        }
      })
    : null

const calculatePercentile = (orderedNumbers: number[], quantile: number): number => {
  if (orderedNumbers.length === 0) {
    return 0
  }
  const index = Math.min(orderedNumbers.length - 1, Math.floor(orderedNumbers.length * quantile))
  return orderedNumbers[index]
}

function finalizeSession(): void {
  if (!activeSession) {
    return
  }

  const { kind, startedAt, frames, raf } = activeSession
  activeSession = null
  cancelAnimationFrame(raf)
  performanceLongFrameObserver?.disconnect()

  const capturedFrames = observedLongFrames
  observedLongFrames = []

  const counter = window.__RENDER_COUNTS__
  const totalCommits = counter?.commits() ?? 0

  const topOffenders = (counter?.report(12) ?? []).map(row => ({
    name: row.name,
    renders: row.renders,
    totalMs: row.totalMs,
    wasted: row.wasted
  }))

  counter?.stop()

  if (frames.length < MINIMUM_FRAME_COUNT) {
    return
  }

  const aggregateDuration = frames.reduce((sum, current) => sum + current, 0)
  const sortedIntervals = [...frames].sort((a, b) => a - b)

  const summaryReport: Sample = {
    commits: totalCommits,
    fps: Math.round((frames.length / aggregateDuration) * 1000 * 10) / 10,
    frames: frames.length,
    kind,
    longFrames: capturedFrames,
    ms: Math.round(performance.now() - startedAt),
    p95: Math.round(calculatePercentile(sortedIntervals, 0.95) * 10) / 10,
    slow33: frames.filter(f => f > 33).length,
    top: topOffenders,
    worst: Math.round(sortedIntervals[sortedIntervals.length - 1] * 10) / 10
  }

  mostRecentReport = summaryReport

  const badgeStyle = `background:${summaryReport.fps < 45 ? '#c0392b' : '#27ae60'};color:#fff;padding:1px 6px;border-radius:3px`
  const logHeader =
    `%c${kind}%c  ${summaryReport.fps}fps  |  ${summaryReport.frames} frames in ${summaryReport.ms}ms  |  ` +
    `p95 ${summaryReport.p95}ms  worst ${summaryReport.worst}ms  |  ${summaryReport.slow33} slow  |  ${totalCommits} commits`

  console.log(logHeader, badgeStyle, 'color:inherit')

  if (topOffenders.length > 0) {
    console.table(topOffenders)
  }

  for (const longFrame of capturedFrames.slice(0, 8)) {
    const scriptsSummary =
      longFrame.scripts.map(s => `${s.invoker}@${s.src} ${s.ms}ms`).join('  |  ') || '(no script >= 5ms)'
    console.log(
      `  [perf] longframe ${longFrame.ms}ms  style+layout ${longFrame.styleMs}ms  block ${longFrame.blockingMs}ms  ->  ${scriptsSummary}`
    )
  }
}

function initiateTracking(gestureKind: string): void {
  if (activeSession) {
    if (activeSession.endTimer) {
      clearTimeout(activeSession.endTimer)
    }
    activeSession.endTimer = setTimeout(finalizeSession, IDLE_COOLDOWN_MS)
    return
  }

  window.__RENDER_COUNTS__?.start()

  try {
    performanceLongFrameObserver?.observe({ buffered: true, type: 'long-animation-frame' })
  } catch {
    // Graceful fallback on engines without long-animation-frame API
  }

  const timestamp = performance.now()

  const sessionData = {
    endTimer: setTimeout(finalizeSession, IDLE_COOLDOWN_MS) as ReturnType<typeof setTimeout> | null,
    frames: [] as number[],
    kind: gestureKind,
    last: timestamp,
    raf: 0,
    startedAt: timestamp
  }

  const frameTick = () => {
    if (activeSession !== sessionData) {
      return
    }

    const currentNow = performance.now()
    sessionData.frames.push(currentNow - sessionData.last)
    sessionData.last = currentNow
    sessionData.raf = requestAnimationFrame(frameTick)
  }

  activeSession = sessionData
  sessionData.raf = requestAnimationFrame(frameTick)
}

function handlePointerDown(event: PointerEvent): void {
  const target = event.target as Element | null
  if (target?.closest?.(RESIZE_HANDLE_QUERY)) {
    initiateTracking('resize')
  }
}

function handlePointerMove(): void {
  if (activeSession?.kind === 'resize') {
    initiateTracking('resize')
  }
}

function handleKeyDown(event: KeyboardEvent): void {
  const target = event.target as Element | null
  if (event.key.length !== 1 && event.key !== 'Backspace') {
    return
  }

  if (target?.closest?.(TEXT_INPUT_QUERY)) {
    initiateTracking('typing')
  }
}

function activateLiveProfiling(): string {
  if (isWatchingEvents) {
    return 'already watching'
  }

  isWatchingEvents = true
  window.addEventListener('pointerdown', handlePointerDown, true)
  window.addEventListener('pointermove', handlePointerMove, true)
  window.addEventListener('keydown', handleKeyDown, true)

  console.log(
    '%cperf-live%c armed — resize a pane or type in composer to capture frame timings.',
    'background:#5a7db0;color:#fff;padding:1px 6px;border-radius:3px',
    'color:inherit'
  )

  return 'watching'
}

function deactivateLiveProfiling(): string {
  isWatchingEvents = false
  window.removeEventListener('pointerdown', handlePointerDown, true)
  window.removeEventListener('pointermove', handlePointerMove, true)
  window.removeEventListener('keydown', handleKeyDown, true)
  finalizeSession()

  return 'stopped'
}

declare global {
  interface Window {
    __PERF_LIVE__?: {
      on: () => string
      off: () => string
      last: () => Sample | null
      watching: () => boolean
    }
  }
}

if (typeof window !== 'undefined' && !window.__PERF_LIVE__) {
  window.__PERF_LIVE__ = {
    last: () => mostRecentReport,
    off: deactivateLiveProfiling,
    on: activateLiveProfiling,
    watching: () => isWatchingEvents
  }

  if (new URLSearchParams(window.location.search).get('perflive') === '1') {
    activateLiveProfiling()
  }
}

export {}
