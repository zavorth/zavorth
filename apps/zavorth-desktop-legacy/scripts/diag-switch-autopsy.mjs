import { sleep } from './perf/lib/cdp.mjs'
import { attach } from './perf/lib/launch.mjs'

const retrieveFlag = (key, fallback) => {
  const index = process.argv.indexOf(`--${key}`)
  return index === -1 ? fallback : process.argv[index + 1]
}

const targetPort = Number(retrieveFlag('port', 9222))
const totalIterations = Number(retrieveFlag('rounds', 8))

const { cdp, teardown } = await attach({ port: targetPort })

const BUILD_SESSION_SWITCH_RUNNER = index => `
  (async () => {
    const candidateRows = [...document.querySelectorAll('[data-slot="row-button"]')].filter(el => el.offsetParent)
    if (candidateRows.length < 2) return JSON.stringify({ error: 'Fewer than two session rows available' })

    const selectedRow = candidateRows[${index} % 2]
    const renderCounter = window.__RENDER_COUNTS__

    renderCounter?.start()
    const startTime = performance.now()
    selectedRow.click()

    let lastMutationTimestamp = performance.now()
    const observer = new MutationObserver(() => {
      lastMutationTimestamp = performance.now()
    })
    observer.observe(document.body, { characterData: true, childList: true, subtree: true })

    const timeoutLimit = performance.now() + 4000
    while (performance.now() < timeoutLimit) {
      await new Promise(resolve => requestAnimationFrame(resolve))
      if (performance.now() - lastMutationTimestamp > 150) break
    }

    observer.disconnect()
    renderCounter?.stop()

    const settledMs = Math.round(performance.now() - startTime - 150)
    const topComponents = renderCounter?.report
      ? renderCounter.report(6).map(item => item.name + ':' + item.renders + '(' + Math.round(item.totalMs) + 'ms)')
      : []

    return JSON.stringify({
      commits: renderCounter?.commits?.() ?? 0,
      rowTitle: (selectedRow.textContent ?? '').slice(0, 24),
      settledMs,
      topRendered: topComponents
    }, null, 2)
  })()
`

try {
  await cdp.send('Runtime.enable')

  for (let cycle = 0; cycle < totalIterations; cycle++) {
    console.log(await cdp.eval(BUILD_SESSION_SWITCH_RUNNER(cycle)))
    await sleep(400)
  }
} finally {
  teardown?.()
}
