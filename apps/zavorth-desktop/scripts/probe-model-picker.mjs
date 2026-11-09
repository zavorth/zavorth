import { CDP } from './perf/lib/cdp.mjs'

const options = process.argv.slice(2)
const getArgument = key => {
  const index = options.indexOf(`--${key}`)
  return index >= 0 ? options[index + 1] : undefined
}

const connectionPort = Number(getArgument('port') ?? 9222)
const totalPasses = Number(getArgument('rounds') ?? 5)
const pause = duration => new Promise(resolve => setTimeout(resolve, duration))

const client = await CDP.connect({ port: connectionPort })
await client.send('Runtime.enable')

const PROBE_PILL_LOCATOR = `(() => {
  const elements = [...document.querySelectorAll('button[aria-label]')]
  const target = elements.find(btn => /model/i.test(btn.getAttribute('aria-label') || '') && btn.closest('[data-slot]'))
  return target ? (target.getAttribute('aria-label') || 'active') : null
})()`

console.log('Detected model selector button:', await client.eval(PROBE_PILL_LOCATOR))

const EXECUTE_BENCHMARK = `
  (async () => {
    const candidateButtons = [...document.querySelectorAll('button[aria-label]')]
    const modelPill = candidateButtons.find(b => /model/i.test(b.getAttribute('aria-label') || ''))
    if (!modelPill) return JSON.stringify({ error: 'Model picker pill not located in DOM' })

    const startTimestamp = performance.now()
    modelPill.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    modelPill.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
    modelPill.click()

    const resolveTimestamp = await new Promise(resolve => {
      const expiration = performance.now() + 5000
      const poll = () => {
        const dialogMenu = document.querySelector('[role="menu"], [role="dialog"] [cmdk-list]')
        if (dialogMenu && dialogMenu.childElementCount > 0) {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now())))
          return
        }
        if (performance.now() > expiration) {
          resolve(null)
          return
        }
        requestAnimationFrame(poll)
      }
      poll()
    })

    const dismiss = () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
    }
    dismiss()

    return JSON.stringify({
      durationMs: resolveTimestamp !== null ? resolveTimestamp - startTimestamp : null,
      success: resolveTimestamp !== null
    })
  })()
`

const results = []
for (let pass = 1; pass <= totalPasses; pass++) {
  const resultJson = await client.eval(EXECUTE_BENCHMARK)
  results.push(JSON.parse(resultJson))
  await pause(600)
}

await client.close()
console.table(results)
