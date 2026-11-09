import { sleep } from './perf/lib/cdp.mjs'
import { attach } from './perf/lib/launch.mjs'

const { cdp, teardown } = await attach({ port: 9222 })

const INTERACTIVE_ROW_TOGGLE = `
  (() => {
    const sessionRows = [...document.querySelectorAll('[data-slot="row-button"]')].filter(el => el.offsetParent)
    if (sessionRows.length < 2) return 'Insufficient rows available for toggle'

    const targetRow = sessionRows.find(item => !item.getAttribute('data-active')) ?? sessionRows[1]
    targetRow.click()
    return 'Activated: ' + (targetRow.textContent ?? '').slice(0, 40)
  })()
`

const timelineEvents = []
let traceCompleted = false

cdp.on('Tracing.dataCollected', payload => {
  timelineEvents.push(...(payload.value ?? []))
})

cdp.on('Tracing.tracingComplete', () => {
  traceCompleted = true
})

try {
  await cdp.send('Runtime.enable')

  await cdp.send('Tracing.start', {
    traceConfig: { includedCategories: ['devtools.timeline'] },
    transferMode: 'ReportEvents'
  })

  console.log(await cdp.eval(INTERACTIVE_ROW_TOGGLE))
  await sleep(2500)
  console.log(await cdp.eval(INTERACTIVE_ROW_TOGGLE))
  await sleep(2500)

  await cdp.send('Tracing.end')

  for (let waiting = 0; !traceCompleted && waiting < 10000; waiting += 200) {
    await sleep(200)
  }

  const categoryTotals = new Map()
  const functionTotals = new Map()

  for (const event of timelineEvents) {
    if (event.ph !== 'X' || typeof event.dur !== 'number') {
      continue
    }

    const durationMs = event.dur / 1000
    categoryTotals.set(event.name, (categoryTotals.get(event.name) ?? 0) + durationMs)

    if (event.name === 'FunctionCall' && event.args?.data?.functionName) {
      const fnName = event.args.data.functionName
      functionTotals.set(fnName, (functionTotals.get(fnName) ?? 0) + durationMs)
    }
  }

  console.log('\n--- Trace Aggregated Categories (ms) ---')
  console.table(
    [...categoryTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, ms]) => ({ category: name, ms: Math.round(ms) }))
  )

  console.log('\n--- Top Javascript Execution Invocations (ms) ---')
  console.table(
    [...functionTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([fn, ms]) => ({ function: fn, ms: Math.round(ms) }))
  )
} finally {
  teardown?.()
}
