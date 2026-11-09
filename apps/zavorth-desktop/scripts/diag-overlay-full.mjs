#!/usr/bin/env node
import WebSocket from 'ws'

let messageIdSequence = 1

function callCdp(ws, method, params = {}) {
  const currentId = messageIdSequence++
  return new Promise((resolve, reject) => {
    const listener = raw => {
      const message = JSON.parse(raw.toString())
      if (message.id === currentId) {
        ws.off('message', listener)
        message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result)
      }
    }
    ws.on('message', listener)
    ws.send(JSON.stringify({ id: currentId, method, params }))
  })
}

async function evalInPage(ws, expression) {
  const response = await callCdp(ws, 'Runtime.evaluate', {
    awaitPromise: true,
    expression,
    returnByValue: true
  })
  return response?.result?.value
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function benchmarkAction(ws, label, action, settleMs = 400) {
  await evalInPage(ws, `__RENDER_COUNTS__?.start(); true`)
  await action(ws)
  await sleep(settleMs)

  const serialized = await evalInPage(ws, `JSON.stringify(__RENDER_COUNTS__?.report() ?? [])`)
  const parsed = JSON.parse(serialized ?? '[]')

  const totalRenders = parsed.reduce((sum, item) => sum + (item.renders ?? 0), 0)
  const totalWasted = parsed.reduce((sum, item) => sum + (item.wasted ?? 0), 0)
  const totalDuration = parsed.reduce((sum, item) => sum + (item.totalMs ?? 0), 0)

  const topWasted = parsed
    .filter(item => item.wasted > 0)
    .sort((a, b) => b.wasted - a.wasted)
    .slice(0, 5)

  console.log(`\n=== [Overlay Benchmark] ${label} ===`)
  console.log(`  Renders: ${totalRenders} | Wasted: ${totalWasted} | Time: ${totalDuration.toFixed(1)}ms`)
  if (topWasted.length > 0) {
    for (const item of topWasted) {
      console.log(`    • ${item.name}: ${item.renders}r / ${item.wasted}w / ${item.totalMs.toFixed(1)}ms`)
    }
  } else {
    console.log(`    • Clean: 0 wasted renders detected`)
  }

  return { label, totalRenders, totalWasted }
}

async function executeFullAudit() {
  const targetsResponse = await fetch('http://127.0.0.1:9222/json/list')
  const targets = await targetsResponse.json()
  const pageTarget = targets.find(t => t.url?.includes('5174')) ?? targets.find(t => t.type === 'page')

  if (!pageTarget) {
    console.error('Renderer target unavailable')
    process.exit(1)
  }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.on('open', resolve)
    ws.on('error', reject)
  })

  await callCdp(ws, 'Runtime.enable')

  await benchmarkAction(ws, 'Route: Starmap', s =>
    evalInPage(s, `window.location.hash='#/starmap'; true`)
  )
  await benchmarkAction(ws, 'Route: Capabilities Hub', s =>
    evalInPage(s, `window.location.hash='#/capabilities'; true`)
  )
  await benchmarkAction(ws, 'Route: Cron Automations', s =>
    evalInPage(s, `window.location.hash='#/cron'; true`)
  )

  ws.close()
}

executeFullAudit().catch(err => {
  console.error('Audit failure:', err)
  process.exit(1)
})
