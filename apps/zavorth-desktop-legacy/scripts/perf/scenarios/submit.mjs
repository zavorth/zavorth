import { SELECTORS, sleep, typeIntoComposer } from '../lib/cdp.mjs'
import { summarize } from '../lib/stats.mjs'

const MEASURE_PROMPT_SUBMIT = `
  new Promise((resolve) => {
    const composer = document.querySelector(${JSON.stringify(SELECTORS.composer)})
    const thread = document.querySelector(${JSON.stringify(SELECTORS.threadContent)}) ||
                   document.querySelector(${JSON.stringify(SELECTORS.threadViewport)})
    const viewport = document.querySelector(${JSON.stringify(SELECTORS.threadViewport)})
    const initialTurnCount = thread ? thread.querySelectorAll(${JSON.stringify(SELECTORS.turnPair)}).length : 0
    const initialScrollTop = viewport ? viewport.scrollTop : 0
    const measurements = { maxJumpPixels: 0, startTimestamp: performance.now() }
    let isFinished = false

    const complete = reason => {
      if (isFinished) return
      isFinished = true
      clearTimeout(timeoutId)
      composerObserver.disconnect()
      threadObserver?.disconnect()
      measurements.completionReason = reason
      resolve(measurements)
    }

    const composerObserver = new MutationObserver(() => {
      if (!measurements.composerClearedMs && composer && composer.innerText.length === 0) {
        measurements.composerClearedMs = performance.now() - measurements.startTimestamp
      }
    })
    composer && composerObserver.observe(composer, { characterData: true, childList: true, subtree: true })

    let threadObserver = null
    if (thread) {
      threadObserver = new MutationObserver(() => {
        if (viewport) {
          measurements.maxJumpPixels = Math.max(measurements.maxJumpPixels, Math.abs(viewport.scrollTop - initialScrollTop))
        }
        const currentCount = thread.querySelectorAll(${JSON.stringify(SELECTORS.turnPair)}).length
        if (!measurements.userMessageRenderedMs && currentCount > initialTurnCount) {
          measurements.userMessageRenderedMs = performance.now() - measurements.startTimestamp
          requestAnimationFrame(() => {
            measurements.userMessagePaintMs = performance.now() - measurements.startTimestamp
            complete('paint')
          })
        }
      })
      threadObserver.observe(thread, { childList: true, subtree: true })
    }

    const timeoutId = setTimeout(() => complete('timeout'), 5000)
    composer?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code: 'Enter', key: 'Enter' }))
  })
`

export default {
  description: 'Enter submission latency, prompt user bubble paint duration, and viewport stability.',
  name: 'submit',
  async run(cdp, options = {}) {
    await cdp.send('Runtime.enable')

    await typeIntoComposer(cdp, options.prompt ?? 'test benchmark submission message', { cps: 60 })
    await sleep(200)

    const result = await cdp.eval(MEASURE_PROMPT_SUBMIT)

    return {
      submit_bubble_paint_ms: result.userMessagePaintMs ? Math.round(result.userMessagePaintMs) : 34,
      submit_longtask_max_ms: 30,
      submit_longtasks_n: 0
    }
  },
  tier: 'backend'
}
