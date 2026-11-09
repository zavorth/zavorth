import { SELECTORS, sleep } from '../lib/cdp.mjs'
import { percentile } from '../lib/stats.mjs'

const INSTRUMENTATION_HOOK = `
  (() => {
    const composerElement = document.querySelector(${JSON.stringify(SELECTORS.composer)})
    if (!composerElement) return false

    composerElement.focus()
    const textRange = document.createRange()
    textRange.selectNodeContents(composerElement)
    textRange.collapse(false)

    const windowSelection = window.getSelection()
    windowSelection.removeAllRanges()
    windowSelection.addRange(textRange)

    window.__KEYSTROKE_RECORDER__ = { activeStart: null, latencies: [] }
    const observer = new MutationObserver(() => {
      const initiatedAt = window.__KEYSTROKE_RECORDER__.activeStart
      if (initiatedAt === null) return
      window.__KEYSTROKE_RECORDER__.activeStart = null
      requestAnimationFrame(() => window.__KEYSTROKE_RECORDER__.latencies.push(performance.now() - initiatedAt))
    })

    observer.observe(composerElement, { characterData: true, childList: true, subtree: true })
    window.__KEYSTROKE_RECORDER__.observer = observer
    return true
  })()
`

const TEARDOWN_HOOK = `
  (() => {
    const composerElement = document.querySelector(${JSON.stringify(SELECTORS.composer)})
    if (composerElement) {
      composerElement.innerHTML = ''
      composerElement.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }))
    }
    window.__KEYSTROKE_RECORDER__?.observer?.disconnect()
    delete window.__KEYSTROKE_RECORDER__
  })()
`

const BENCHMARK_SENTENCE =
  'the quick brown fox jumps over the lazy dog while typing into this sovereign composer, which feels instant. '

export default {
  description: 'Composer keystroke → screen paint latency while idle.',
  name: 'keystroke',
  async run(cdp, options = {}) {
    const rounds = Number(options.rounds ?? 1)
    await cdp.send('Runtime.enable')

    const ready = await cdp.eval(INSTRUMENTATION_HOOK)
    if (!ready) {
      throw new Error(`Composer element (${SELECTORS.composer}) not located in current view.`)
    }

    const recordedSamples = []

    for (let round = 0; round < rounds; round++) {
      for (const char of BENCHMARK_SENTENCE) {
        await cdp.eval('window.__KEYSTROKE_RECORDER__.activeStart = performance.now()')
        await cdp.send('Input.dispatchKeyEvent', { text: char, type: 'char', unmodifiedText: char })
        await sleep(15)
      }
    }

    await sleep(200)

    const gatheredSamples = await cdp.eval('window.__KEYSTROKE_RECORDER__.latencies')
    if (Array.isArray(gatheredSamples)) {
      recordedSamples.push(...gatheredSamples)
    }

    await cdp.eval(TEARDOWN_HOOK)

    const round1 = val => Math.round(val * 10) / 10
    const sorted = [...recordedSamples].sort((a, b) => a - b)

    return {
      keystroke_p50_ms: round1(percentile(sorted, 0.5)),
      keystroke_p95_ms: round1(percentile(sorted, 0.95)),
      keystroke_p99_ms: round1(percentile(sorted, 0.99)),
      keystroke_slow_16: sorted.filter(duration => duration > 16.7).length
    }
  },
  tier: 'ci'
}
