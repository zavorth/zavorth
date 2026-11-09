const WHEEL_NOTCHES = 14
const PIXELS_PER_NOTCH = 120
const NOTCH_INTERVAL_MS = 130
const THRESHOLD_REVERSE_PX = 6
const THRESHOLD_LURCH_PX = 60

const targetsResponse = await fetch('http://127.0.0.1:9222/json/list')
const targetList = await targetsResponse.json()
const activePage = targetList.find(t => t.type === 'page' && t.url.startsWith('http'))

if (!activePage) {
  console.error('No debugging page target found on port 9222.')
  process.exit(1)
}

const socket = new WebSocket(activePage.webSocketDebuggerUrl)
let sequenceId = 0
const pendingRequests = new Map()

socket.addEventListener('message', event => {
  const payload = JSON.parse(event.data)
  if (payload.id != null && pendingRequests.has(payload.id)) {
    pendingRequests.get(payload.id)(payload)
    pendingRequests.delete(payload.id)
  }
})

await new Promise(resolve => socket.addEventListener('open', resolve))

const dispatchCdp = (method, params = {}) =>
  new Promise(resolve => {
    const id = ++sequenceId
    pendingRequests.set(id, resolve)
    socket.send(JSON.stringify({ id, method, params }))
  })

const executeEvaluation = async expr => {
  const result = await dispatchCdp('Runtime.evaluate', { expression: expr, returnByValue: true })
  if (result.result?.exceptionDetails) {
    throw new Error(result.result.exceptionDetails.text)
  }
  return result.result?.result?.value
}

console.log('Attaching scroll reset diagnostic to thread viewport...')

await executeEvaluation(`(() => {
  const viewport = document.querySelector('[data-slot="aui_thread-viewport"]')
  if (!viewport) return 'no viewport'
  viewport.style.overflowAnchor = 'none'
  return 'applied overflowAnchor: none'
})()`)

for (let notch = 0; notch < WHEEL_NOTCHES; notch++) {
  await dispatchCdp('Input.dispatchMouseEvent', {
    deltaX: 0,
    deltaY: -PIXELS_PER_NOTCH,
    type: 'mouseWheel',
    x: 500,
    y: 400
  })
  await new Promise(r => setTimeout(r, NOTCH_INTERVAL_MS))
}

const finalMetrics = await executeEvaluation(`(() => {
  const viewport = document.querySelector('[data-slot="aui_thread-viewport"]')
  return JSON.stringify({
    clientHeight: viewport?.clientHeight ?? 0,
    scrollHeight: viewport?.scrollHeight ?? 0,
    scrollTop: viewport?.scrollTop ?? 0
  })
})()`)

console.log('Scroll sweep complete:', JSON.parse(finalMetrics))
socket.close()
