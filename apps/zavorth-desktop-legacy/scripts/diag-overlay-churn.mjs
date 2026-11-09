#!/usr/bin/env node
import WebSocket from 'ws'

let messageCounter = 1

function invokeCdp(socket, method, params = {}) {
  const messageId = messageCounter++
  return new Promise((resolve, reject) => {
    const handleIncoming = raw => {
      const parsed = JSON.parse(raw.toString())
      if (parsed.id === messageId) {
        socket.off('message', handleIncoming)
        if (parsed.error) reject(new Error(JSON.stringify(parsed.error)))
        else resolve(parsed.result)
      }
    }
    socket.on('message', handleIncoming)
    socket.send(JSON.stringify({ id: messageId, method, params }))
  })
}

async function findActiveTarget() {
  const response = await fetch('http://127.0.0.1:9222/json/list')
  const items = await response.json()
  return (
    items.find(t => t.url?.includes('5174')) ??
    items.find(t => t.type === 'page' && !t.url.startsWith('devtools'))
  )
}

async function executeExpression(socket, expr) {
  const result = await invokeCdp(socket, 'Runtime.evaluate', {
    awaitPromise: true,
    expression: expr,
    returnByValue: true
  })
  return result?.result?.value
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

async function runDiagnostics() {
  const target = await findActiveTarget()
  if (!target) {
    console.error('Renderer target process not found')
    process.exit(1)
  }

  console.log(`Connecting to debugger target: ${target.url}`)
  const ws = new WebSocket(target.webSocketDebuggerUrl)

  await new Promise((resolve, reject) => {
    ws.on('open', resolve)
    ws.on('error', reject)
  })

  await invokeCdp(ws, 'Runtime.enable')

  console.log('Sampling idle render metrics...')
  await executeExpression(ws, `__RENDER_COUNTS__?.start(); true`)
  await delay(2000)
  await executeExpression(ws, `__RENDER_COUNTS__?.stop(); true`)

  const reportString = await executeExpression(ws, `JSON.stringify(__RENDER_COUNTS__?.report() ?? [])`)
  const parsedComponents = JSON.parse(reportString ?? '[]')

  console.log('\nTop Churning Components:')
  console.table(
    parsedComponents
      .sort((a, b) => b.wasted - a.wasted)
      .slice(0, 10)
      .map(item => ({
        name: item.name,
        renders: item.renders,
        totalMs: Math.round(item.totalMs),
        wasted: item.wasted
      }))
  )

  ws.close()
}

runDiagnostics().catch(err => {
  console.error('Diagnostic error:', err)
  process.exit(1)
})
