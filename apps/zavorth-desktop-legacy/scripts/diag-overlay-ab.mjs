#!/usr/bin/env node
import WebSocket from 'ws'

const SAMPLE_RUNS = 3
let messageSequence = 1

function dispatchCdp(ws, method, params = {}) {
  const id = messageSequence++
  return new Promise((resolve, reject) => {
    const handler = rawData => {
      const message = JSON.parse(rawData)
      if (message.id === id) {
        ws.off('message', handler)
        message.error ? reject(message.error) : resolve(message.result)
      }
    }
    ws.on('message', handler)
    ws.send(JSON.stringify({ id, method, params }))
  })
}

async function evaluateExpression(ws, code) {
  const result = await dispatchCdp(ws, 'Runtime.evaluate', {
    awaitPromise: true,
    expression: code,
    returnByValue: true
  })
  return result?.result?.value
}

const pause = durationMs => new Promise(resolve => setTimeout(resolve, durationMs))

const computeMedian = numbers => {
  const sorted = [...numbers].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

async function locateDebuggerEndpoint() {
  const endpointList = await (await fetch('http://127.0.0.1:9222/json/list')).json()
  const target = endpointList.find(item => item.type === 'page' && (item.url || '').includes('5174'))
  if (!target) throw new Error('Target desktop renderer instance not located on port 5174')
  return target.webSocketDebuggerUrl
}

async function measureSurfaceIdleWaste(ws, setupFn, observationPeriodMs) {
  await setupFn(ws)
  await pause(300)
  await evaluateExpression(ws, `__RENDER_COUNTS__?.start(); true`)
  await pause(observationPeriodMs)
  const reportJson = await evaluateExpression(ws, `JSON.stringify(__RENDER_COUNTS__?.report() ?? [])`)
  const parsedRecords = JSON.parse(reportJson ?? '[]')
  return parsedRecords.reduce((total, component) => total + (component.wasted ?? 0), 0)
}

async function executeBenchmark() {
  const debuggerUrl = await locateDebuggerEndpoint()
  const ws = new WebSocket(debuggerUrl)
  await new Promise((resolve, reject) => {
    ws.on('open', resolve)
    ws.on('error', reject)
  })
  await dispatchCdp(ws, 'Runtime.enable')

  const benchmarkSurfaces = [
    ['Artifacts', client => evaluateExpression(client, `window.location.hash='#/artifacts'; true`), 2000],
    ['Messaging', client => evaluateExpression(client, `window.location.hash='#/messaging'; true`), 2000],
    ['Cron', client => evaluateExpression(client, `window.location.hash='#/cron'; true`), 2000],
    ['Profiles', client => evaluateExpression(client, `window.location.hash='#/profiles'; true`), 2000],
    ['Agents', client => evaluateExpression(client, `window.location.hash='#/agents'; true`), 2000],
    ['Starmap', client => evaluateExpression(client, `window.location.hash='#/starmap'; true`), 2000],
    ['Webhooks', client => evaluateExpression(client, `window.location.hash='#/webhooks'; true`), 2000],
    [
      'CommandCenter/System',
      async client => {
        await evaluateExpression(client, `window.location.hash='#/command-center'; true`)
        await pause(400)
        await evaluateExpression(
          client,
          `Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === 'System')?.click(); true`
        )
      },
      2000
    ]
  ]

  const benchmarkTag = process.argv[2] || 'SOVEREIGN_RUN'
  console.log(`\n=== Zavorth Surface Idle Benchmark: ${benchmarkTag} (Median of ${SAMPLE_RUNS}) ===`)

  for (const [name, setup, holdDuration] of benchmarkSurfaces) {
    const wasteMeasurements = []
    for (let run = 0; run < SAMPLE_RUNS; run++) {
      wasteMeasurements.push(await measureSurfaceIdleWaste(ws, setup, holdDuration))
    }
    const medianWaste = computeMedian(wasteMeasurements)
    console.log(`  • ${name.padEnd(24)}: ${medianWaste} wasted renders (${wasteMeasurements.join(', ')})`)
  }

  ws.close()
}

executeBenchmark().catch(err => {
  console.error('Benchmark execution halted:', err)
  process.exit(1)
})
