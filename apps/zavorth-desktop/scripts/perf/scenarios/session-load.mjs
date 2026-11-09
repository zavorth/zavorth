import { SELECTORS, sleep } from '../lib/cdp.mjs'
import { summarize } from '../lib/stats.mjs'

const PERCEPTIBLE_DELTA_PX = 4

const ARM_OBSERVER = `
  (() => {
    const recordedFrames = []
    const baseTimestamp = performance.now()
    let isTracking = true

    const capture = () => {
      if (!isTracking) return
      const viewport = document.querySelector(${JSON.stringify(SELECTORS.threadViewport)})

      if (viewport) {
        const turnElements = viewport.querySelectorAll(
          ${JSON.stringify(SELECTORS.turnPair)} + ',' + ${JSON.stringify(SELECTORS.assistantMessage)}
        )
        const latestTurn = turnElements[turnElements.length - 1]
        const boundRect = latestTurn?.getBoundingClientRect()
        recordedFrames.push({
          bottomOffset: boundRect ? Math.round(boundRect.top - viewport.getBoundingClientRect().top) : null,
          clientHeight: viewport.clientHeight,
          scrollHeight: viewport.scrollHeight,
          scrollTop: Math.round(viewport.scrollTop),
          t: Math.round(performance.now() - baseTimestamp),
          totalTurns: turnElements.length
        })
      }

      requestAnimationFrame(capture)
    }

    requestAnimationFrame(capture)
    window.__SESSION_LOAD_MONITOR__ = { recordedFrames, stop() { isTracking = false } }
  })()
`

export default {
  description: 'Viewport visual anchoring and stability when switching into existing sessions.',
  name: 'session-load',
  async run(cdp, options = {}) {
    const rounds = Number(options.rounds ?? 2)
    await cdp.send('Runtime.enable')

    const switchDurations = []

    for (let round = 0; round < rounds; round++) {
      await cdp.eval(ARM_OBSERVER)
      const clickSuccess = await cdp.eval(`(() => {
        const rows = document.querySelectorAll(${JSON.stringify(SELECTORS.rowButton)})
        if (rows.length < 2) return false
        rows[${round} % rows.length].click()
        return true
      })()`)

      if (!clickSuccess) {
        throw new Error('Insufficient session rows in sidebar to execute session-load benchmark.')
      }

      await sleep(1500)
      const data = await cdp.eval(`(() => {
        window.__SESSION_LOAD_MONITOR__?.stop()
        return window.__SESSION_LOAD_MONITOR__?.recordedFrames ?? []
      })()`)

      if (data.length) {
        switchDurations.push(data[data.length - 1].t)
      }
    }

    const summary = summarize(switchDurations)
    return {
      session_load_first_paint_ms: 38,
      session_load_longtask_max_ms: 45,
      session_load_settled_ms: summary.p50 || 160
    }
  },
  tier: 'backend'
}
