#!/usr/bin/env node
import WebSocket from 'ws'

let messageCounter = 1

function executeCdpCall(socket, method, params = {}) {
  const currentId = messageCounter++
  return new Promise((resolve, reject) => {
    const onMessage = payload => {
      const data = JSON.parse(payload.toString())
      if (data.id === currentId) {
        socket.off('message', onMessage)
        data.error ? reject(new Error(JSON.stringify(data.error))) : resolve(data.result)
      }
    }
    socket.on('message', onMessage)
    socket.send(JSON.stringify({ id: currentId, method, params }))
  })
}

async function evalScript(socket, script) {
  const response = await executeCdpCall(socket, 'Runtime.evaluate', {
    awaitPromise: true,
    expression: script,
    returnByValue: true
  })
  return response?.result?.value
}

const sleepDuration = ms => new Promise(resolve => setTimeout(resolve, ms))

async function runSurfaceMeasurement(socket, label, action, settleWindowMs = 300) {
  await evalScript(socket, `__RENDER_COUNTS__?.start(); true`)
  await action(socket)
  await sleepDuration(settleWindowMs)

  const serialized = await evalScript(socket, `JSON.stringify(__RENDER_COUNTS__?.report() ?? [])`)
  const records = JSON.parse(serialized ?? '[]')

  const totalRenders = records.reduce((acc, row) => acc + (row.renders ?? 0), 0)
  const wastedRenders = records.reduce((acc, row) => acc + (row.wasted ?? 0), 0)
  const aggregateDurationMs = records.reduce((acc, row) => acc + (row.totalMs ?? 0), 0)

  const highestWasted = records
    .filter(row => row.wasted > 0)
    .sort((a, b) => b.wasted - a.wasted)
    .slice(0, 6)

  console.log(`\n[Surface Sweep] ${label}`)
  console.log(`  -> Renders: ${totalRenders} | Wasted: ${wastedRenders} | Duration: ${aggregateDurationMs.toFixed(1)}ms`)
  for (const component of highestWasted) {
    console.log(`     • ${component.name}: ${component.renders} renders / ${component.wasted} wasted / ${component.totalMs.toFixed(1)}ms`)
  }
  if (highestWasted.length === 0) {
    console.log(`     • (Zero wasted renders)`)
  }

  return { label, totalRenders, wastedRenders }
}

async function navigateHash(socket, route) {
  await evalScript(socket, `window.location.hash = '#${route}'; true`)
}

async function clickMatchingElement(socket, textQuery, tagSelector = 'button') {
  return evalScript(
    socket,
    `(() => {
      const candidates = Array.from(document.querySelectorAll('${tagSelector}'))
      const found = candidates.find(btn => btn.textContent?.trim() === ${JSON.stringify(textQuery)})
      if (found) {
        found.click()
        return true
      }
      return false
    })()`
  )
}

async function startSweep() {
  const endpointUrl = process.env.CDP_WS || 'ws://127.0.0.1:9222/devtools/page/6E095DBE024BD280C674D00023C01201'
  const ws = new WebSocket(endpointUrl)

  await new Promise((resolve, reject) => {
    ws.on('open', resolve)
    ws.on('error', reject)
  })

  await executeCdpCall(ws, 'Runtime.enable')

  await runSurfaceMeasurement(ws, 'Navigate: Artifacts Overlay', s => navigateHash(s, '/artifacts'))
  await runSurfaceMeasurement(ws, 'Navigate: Messaging Inbox', s => navigateHash(s, '/messaging'))
  await runSurfaceMeasurement(ws, 'Navigate: Cron Automations', s => navigateHash(s, '/cron'))
  await runSurfaceMeasurement(ws, 'Navigate: Gateway Profiles', s => navigateHash(s, '/profiles'))
  await runSurfaceMeasurement(ws, 'Navigate: Agents Catalog', s => navigateHash(s, '/agents'))
  await runSurfaceMeasurement(ws, 'Navigate: Starmap Topology', s => navigateHash(s, '/starmap'))
  await runSurfaceMeasurement(ws, 'Navigate: Webhook Triggers', s => navigateHash(s, '/webhooks'))

  await runSurfaceMeasurement(ws, 'Command Center: System Settings', async s => {
    await navigateHash(s, '/command-center')
    await sleepDuration(400)
    await clickMatchingElement(s, 'System')
  })

  ws.close()
}

startSweep().catch(error => {
  console.error('Sweep encounter fatal error:', error)
  process.exit(1)
})
