import { attach } from './perf/lib/launch.mjs'

const { cdp, teardown } = await attach({ port: 9222 })

const BENCHMARK_TYPING_SCRIPT = `
  (async () => {
    const inputElement = [...document.querySelectorAll('[contenteditable="true"]')].find(el => el.offsetParent)
    if (!inputElement) return JSON.stringify({ error: 'Editable composer element not present' })

    inputElement.focus()
    const frameLatencies = []
    const sampleCharacters = 'abcdefghij'

    for (let cycle = 0; cycle < 30; cycle++) {
      const char = sampleCharacters[cycle % sampleCharacters.length]
      const timestamp = performance.now()

      inputElement.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: char }))
      inputElement.textContent += char
      inputElement.dispatchEvent(new InputEvent('input', { bubbles: true, data: char, inputType: 'insertText' }))
      inputElement.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: char }))

      await new Promise(resolve => requestAnimationFrame(resolve))
      frameLatencies.push(performance.now() - timestamp)

      await new Promise(resolve => setTimeout(resolve, 80))
    }

    inputElement.textContent = ''
    inputElement.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }))

    const sortedDurations = [...frameLatencies].sort((a, b) => a - b)
    const percentile = fraction => sortedDurations[Math.min(sortedDurations.length - 1, Math.floor(sortedDurations.length * fraction))]
    const activeStreamParts = (() => {
      try { return document.querySelectorAll('[data-status="running"]').length } catch { return -1 }
    })()

    return JSON.stringify({
      durationP50Ms: Math.round(percentile(0.5) * 10) / 10,
      durationP95Ms: Math.round(percentile(0.95) * 10) / 10,
      exceeding16ms: frameLatencies.filter(time => time > 16.7).length,
      exceeding33ms: frameLatencies.filter(time => time > 33.3).length,
      runningParts: activeStreamParts,
      worstMs: Math.round(sortedDurations[sortedDurations.length - 1] * 10) / 10
    }, null, 2)
  })()
`

try {
  await cdp.send('Runtime.enable')
  console.log(await cdp.eval(BENCHMARK_TYPING_SCRIPT))
} finally {
  teardown?.()
}
