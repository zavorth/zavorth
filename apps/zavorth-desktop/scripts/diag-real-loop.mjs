import { sleep } from './perf/lib/cdp.mjs'
import { attach } from './perf/lib/launch.mjs'

const parseCliArg = (key, fallbackValue) => {
  const index = process.argv.indexOf(`--${key}`)
  return index === -1 ? fallbackValue : process.argv[index + 1]
}

const cdpPort = Number(parseCliArg('port', 9222))
const totalSwitches = Number(parseCliArg('switches', 6))

const { cdp, teardown } = await attach({ port: cdpPort })

const SESSION_SWITCH_BENCHMARK = totalIterations => `
  (async () => {
    const sessionRows = [...document.querySelectorAll('[data-slot="row-button"]')]
      .filter(el => el.offsetParent && (el.textContent ?? '').trim())

    if (sessionRows.length < 2) {
      return JSON.stringify({ error: 'Requires at least 2 active session rows, found ' + sessionRows.length })
    }

    const switchMetrics = []
    for (let index = 0; index < ${totalIterations}; index++) {
      const targetRow = sessionRows[index % Math.min(sessionRows.length, 4)]
      const startTimestamp = performance.now()

      targetRow.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: 1 }))
      targetRow.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0 }))
      targetRow.click()

      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const firstPaintDuration = performance.now() - startTimestamp

      let lastMutationTimestamp = performance.now()
      const threadViewport = document.querySelector('[data-slot="aui_thread-viewport"]') ?? document.body

      const mutationObserver = new MutationObserver(() => {
        lastMutationTimestamp = performance.now()
      })
      mutationObserver.observe(threadViewport, { childList: true, subtree: true, characterData: true })

      const deadline = performance.now() + 3000
      while (performance.now() < deadline) {
        await new Promise(resolve => requestAnimationFrame(resolve))
        if (performance.now() - lastMutationTimestamp > 100) break
      }
      mutationObserver.disconnect()

      const settledDuration = performance.now() - startTimestamp
      switchMetrics.push({
        firstPaintMs: Math.round(firstPaintDuration * 10) / 10,
        label: (targetRow.textContent ?? '').trim().slice(0, 24),
        settledMs: Math.round(settledDuration * 10) / 10
      })
    }

    return JSON.stringify(switchMetrics, null, 2)
  })()
`

try {
  await cdp.send('Runtime.enable')
  const results = await cdp.eval(SESSION_SWITCH_BENCHMARK(totalSwitches))
  console.log('Real-App Session Switch Metrics:\n', results)
} finally {
  teardown?.()
}
