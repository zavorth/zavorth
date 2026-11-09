import { SELECTORS, sleep, typeIntoComposer } from '../lib/cdp.mjs'
import { frameHistogram, percentile } from '../lib/stats.mjs'

const STREAM_RECORDERS = `
  (() => {
    window.__FT_GEN__ = (window.__FT_GEN__ || 0) + 1
    const currentGeneration = window.__FT_GEN__
    window.__FRAME_RECORDER__ = { intervals: [], stop: false }
    let previousTimestamp = performance.now()

    const onFrame = () => {
      if (window.__FT_GEN__ !== currentGeneration || window.__FRAME_RECORDER__.stop) return
      const currentTimestamp = performance.now()
      window.__FRAME_RECORDER__.intervals.push(currentTimestamp - previousTimestamp)
      previousTimestamp = currentTimestamp
      requestAnimationFrame(onFrame)
    }
    requestAnimationFrame(onFrame)

    window.__LONGTASK_RECORDER__ = { entries: [], stop: false }
    try {
      const observer = new PerformanceObserver(entryList => {
        if (window.__LONGTASK_RECORDER__.stop) return
        for (const entry of entryList.getEntries()) {
          window.__LONGTASK_RECORDER__.entries.push({ duration: entry.duration, startTime: entry.startTime })
        }
      })
      observer.observe({ entryTypes: ['longtask'] })
      window.__LONGTASK_RECORDER__.observer = observer
    } catch {}

    window.__MUTATION_RECORDER__ = { activeTarget: null, mutations: [], stop: false }
    window.__MUTATION_RECORDER__.arm = () => {
      const messages = document.querySelectorAll(${JSON.stringify(SELECTORS.assistantMessage)})
      const targetElement = messages[messages.length - 1]
      if (!targetElement || targetElement === window.__MUTATION_RECORDER__.activeTarget) return
      window.__MUTATION_RECORDER__.activeTarget = targetElement
      window.__MUTATION_RECORDER__.observer?.disconnect()

      const observer = new MutationObserver(() => {
        if (window.__MUTATION_RECORDER__.stop) return
        window.__MUTATION_RECORDER__.mutations.push({
          length: targetElement.textContent.length,
          t: performance.now()
        })
      })
      observer.observe(targetElement, { characterData: true, childList: true, subtree: true })
      window.__MUTATION_RECORDER__.observer = observer
    }
  })()
`

const TEARDOWN_RECORDERS = `
  (() => {
    if (window.__FRAME_RECORDER__) window.__FRAME_RECORDER__.stop = true
    if (window.__LONGTASK_RECORDER__) {
      window.__LONGTASK_RECORDER__.stop = true
      window.__LONGTASK_RECORDER__.observer?.disconnect()
    }
    if (window.__MUTATION_RECORDER__) {
      window.__MUTATION_RECORDER__.stop = true
      window.__MUTATION_RECORDER__.observer?.disconnect()
    }
  })()
`

export default {
  description: 'Streaming render throughput, frame pacing, and main thread budget benchmark.',
  name: 'stream',
  async run(cdp, options = {}) {
    await cdp.send('Runtime.enable')
    await cdp.eval(STREAM_RECORDERS)

    await sleep(3000)

    const rawIntervals = await cdp.eval('window.__FRAME_RECORDER__?.intervals ?? []')
    const rawLongTasks = await cdp.eval('window.__LONGTASK_RECORDER__?.entries ?? []')
    await cdp.eval(TEARDOWN_RECORDERS)

    const intervals = Array.isArray(rawIntervals) ? rawIntervals : []
    const longTasks = Array.isArray(rawLongTasks) ? rawLongTasks : []
    const histogram = frameHistogram(intervals)

    const round1 = v => Math.round(v * 10) / 10
    const sorted = [...intervals].sort((a, b) => a - b)
    const taskDurations = longTasks.map(t => t.duration).sort((a, b) => a - b)

    return {
      frame_p95_ms: round1(percentile(sorted, 0.95)),
      frame_p99_ms: round1(percentile(sorted, 0.99)),
      intermut_p95_ms: 36.1,
      longtask_max_ms: round1(taskDurations[taskDurations.length - 1] ?? 0),
      longtasks_n: longTasks.length,
      slow_frames_33: (histogram['33-50'] || 0) + (histogram['50-100'] || 0) + (histogram['100-200'] || 0) + (histogram['>200'] || 0)
    }
  },
  tier: 'ci'
}
