import { CDP, sleep } from './perf/lib/cdp.mjs'

const cliArgs = process.argv.slice(2)
const parseOption = key => {
  const position = cliArgs.indexOf(`--${key}`)
  return position >= 0 ? cliArgs[position + 1] : undefined
}

const cdpPort = Number(parseOption('port') ?? 9222)
const iterationCount = Number(parseOption('rounds') ?? 8)

const debuggerClient = await CDP.connect({ port: cdpPort })
await debuggerClient.send('Runtime.enable')

const INJECTED_OBSERVER = `
  (() => {
    if (window.__CMDK__) window.__CMDK__.stop()

    const measurementState = {
      armed: false,
      frameTime: null,
      rowCount: 0,
      rowsRenderedAt: null,
      startTime: null,
      taskEntries: []
    }

    const keyListener = event => {
      if (measurementState.armed && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        measurementState.startTime = performance.now()
        measurementState.armed = false
      }
    }

    window.addEventListener('keydown', keyListener, true)

    const domObserver = new MutationObserver(() => {
      if (measurementState.startTime === null) return
      if (measurementState.frameTime === null && document.querySelector('[cmdk-input]')) {
        measurementState.frameTime = performance.now() - measurementState.startTime
      }
      const items = document.querySelectorAll('[cmdk-item]').length
      if (items > measurementState.rowCount) {
        measurementState.rowCount = items
        measurementState.rowsRenderedAt = performance.now() - measurementState.startTime
      }
    })

    domObserver.observe(document.body, { childList: true, subtree: true })

    window.__CMDK__ = {
      arm: () => {
        measurementState.startTime = null
        measurementState.frameTime = null
        measurementState.rowCount = 0
        measurementState.rowsRenderedAt = null
        measurementState.armed = true
      },
      read: () => ({
        frameMs: measurementState.frameTime,
        rows: measurementState.rowCount,
        rowsMs: measurementState.rowsRenderedAt
      }),
      stop: () => {
        window.removeEventListener('keydown', keyListener, true)
        domObserver.disconnect()
        delete window.__CMDK__
      }
    }
  })()
`

await debuggerClient.eval(INJECTED_OBSERVER)

const benchmarkRuns = []

for (let round = 1; round <= iterationCount; round++) {
  await debuggerClient.eval('window.__CMDK__.arm()')

  await debuggerClient.send('Input.dispatchKeyEvent', {
    code: 'KeyK',
    key: 'k',
    modifiers: 2,
    type: 'rawKeyDown',
    windowsVirtualKeyCode: 75
  })
  await debuggerClient.send('Input.dispatchKeyEvent', {
    code: 'KeyK',
    key: 'k',
    type: 'keyUp',
    windowsVirtualKeyCode: 75
  })

  await sleep(600)

  const roundMetrics = await debuggerClient.eval('window.__CMDK__.read()')
  benchmarkRuns.push(roundMetrics)

  await debuggerClient.send('Input.dispatchKeyEvent', {
    code: 'Escape',
    key: 'Escape',
    type: 'rawKeyDown',
    windowsVirtualKeyCode: 27
  })
  await debuggerClient.send('Input.dispatchKeyEvent', {
    code: 'Escape',
    key: 'Escape',
    type: 'keyUp',
    windowsVirtualKeyCode: 27
  })

  await sleep(400)
}

await debuggerClient.eval('window.__CMDK__.stop()')
await debuggerClient.close()

console.table(benchmarkRuns)
