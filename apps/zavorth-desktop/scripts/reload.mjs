const targetsResponse = await fetch('http://127.0.0.1:9222/json')
const debuggerTargets = await targetsResponse.json()
const rendererTarget = debuggerTargets.find(target => target.url?.includes('5174'))

if (!rendererTarget) {
  console.error('Zavorth desktop renderer process target not found')
  process.exit(1)
}

const socket = new WebSocket(rendererTarget.webSocketDebuggerUrl)
let requestCounter = 0
const pendingRequests = new Map()

socket.addEventListener('message', event => {
  const message = JSON.parse(event.data)
  if (pendingRequests.has(message.id)) {
    pendingRequests.get(message.id)(message)
    pendingRequests.delete(message.id)
  }
})

await new Promise(resolve => socket.addEventListener('open', resolve))

function sendCdpCommand(method, params = {}) {
  return new Promise(resolve => {
    const requestId = ++requestCounter
    pendingRequests.set(requestId, resolve)
    socket.send(JSON.stringify({ id: requestId, method, params }))
  })
}

await sendCdpCommand('Page.reload', { ignoreCache: true })
console.log('Zavorth desktop renderer reload dispatched')

await new Promise(resolve => setTimeout(resolve, 2500))

const evaluation = await sendCdpCommand('Runtime.evaluate', {
  expression: `JSON.stringify({
    composerPresent: !!document.querySelector("[contenteditable=true]"),
    hasDiagnosticsProbe: !!window.__PERF_PROBE__,
    locationHash: location.hash
  })`,
  returnByValue: true
})

console.log(evaluation.result?.result?.value)
socket.close()
