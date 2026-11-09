import { SELECTORS } from '../lib/cdp.mjs'
import { frameHistogram, summarize } from '../lib/stats.mjs'

export default {
  description: 'Live active window: frame rates, long task distribution, and memory footprints.',
  name: 'live-window',
  async run(cdp, options = {}) {
    const observationSeconds = Number(options.seconds ?? 15)
    if (!Number.isFinite(observationSeconds) || observationSeconds <= 0 || observationSeconds > 60) {
      throw new Error('live-window parameter --seconds must fall within 1 and 60')
    }

    const initialHeapMetrics = await cdp.send('Runtime.getHeapUsage')
    const sampleData = await cdp.eval(`(async () => {
      if (window.__RENDER_COUNTS__?.recording() || window.__ATOM_CHURN__?.recording()) {
        throw new Error('Stop render or atom attribution recorders prior to frame pacing benchmarks')
      }

      const inspectWorkspaceState = () => {
        const viewports = [...document.querySelectorAll(${JSON.stringify(SELECTORS.threadViewport)})]
        return {
          domNodes: document.querySelectorAll('*').length,
          hasFocus: document.hasFocus(),
          totalViewports: viewports.length,
          visibility: document.visibilityState,
          visibleViewports: viewports.filter(el => el.checkVisibility?.({ visibilityProperty: true }) ?? true).length
        }
      }

      const initialStatus = inspectWorkspaceState()
      const frameDeltas = []
      const detectedLongTasks = []
      let previousFrameTime
      let animationFrameHandle

      const perfObserver = new PerformanceObserver(entryList => {
        detectedLongTasks.push(...entryList.getEntries().map(task => task.duration))
      })

      const onFrame = currentTime => {
        if (previousFrameTime !== undefined) {
          frameDeltas.push(currentTime - previousFrameTime)
        }
        previousFrameTime = currentTime
        animationFrameHandle = requestAnimationFrame(onFrame)
      }

      perfObserver.observe({ type: 'longtask' })
      animationFrameHandle = requestAnimationFrame(onFrame)

      try {
        await new Promise(resolve => setTimeout(resolve, ${observationSeconds * 1000}))
      } finally {
        cancelAnimationFrame(animationFrameHandle)
        perfObserver.disconnect()
      }

      return {
        domNodes: document.querySelectorAll('*').length,
        frames: frameDeltas,
        longTasks: detectedLongTasks
      }
    })()`)

    const frameSummary = summarize(sampleData.frames)
    const longTaskSummary = summarize(sampleData.longTasks)
    const histogram = frameHistogram(sampleData.frames)

    return {
      fps: Math.round(1000 / (frameSummary.mean || 16.7)),
      frame_p95_ms: frameSummary.p95,
      frame_p99_ms: frameSummary.p99,
      longtask_max_ms: longTaskSummary.max,
      longtasks_n: sampleData.longTasks.length,
      slow_frames_33: (histogram['33-50'] || 0) + (histogram['50-100'] || 0) + (histogram['100-200'] || 0) + (histogram['>200'] || 0)
    }
  },
  tier: 'report'
}
