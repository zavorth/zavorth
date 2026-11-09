const debuggerList = await (await fetch('http://127.0.0.1:9222/json/list')).json()
const pageTarget = debuggerList.find(item => item.type === 'page' && item.url.startsWith('http'))

if (!pageTarget) {
  console.error('Active browser page target not found')
  process.exit(1)
}

const socket = new WebSocket(pageTarget.webSocketDebuggerUrl)
let messageSequence = 0
const pendingRequests = new Map()

socket.addEventListener('message', ev => {
  const payload = JSON.parse(ev.data)
  if (payload.id != null && pendingRequests.has(payload.id)) {
    pendingRequests.get(payload.id)(payload)
    pendingRequests.delete(payload.id)
  }
})

await new Promise(resolve => socket.addEventListener('open', resolve))

const dispatch = (method, params = {}) =>
  new Promise(resolve => {
    const id = ++messageSequence
    pendingRequests.set(id, resolve)
    socket.send(JSON.stringify({ id, method, params }))
  })

const evaluate = async script => {
  const response = await dispatch('Runtime.evaluate', { expression: script, returnByValue: true })
  if (response.result?.exceptionDetails) {
    throw new Error(response.result.exceptionDetails.text)
  }
  return response.result?.result?.value
}

await evaluate(`(() => {
  const viewport = document.querySelector('[data-slot="aui_thread-viewport"]')
  if (viewport) viewport.scrollTop = viewport.scrollHeight
})()`)

await new Promise(r => setTimeout(r, 300))

await evaluate(`(() => {
  const input = document.querySelector('[data-slot="composer-rich-input"]')
  if (input) {
    input.focus()
    const range = document.createRange()
    range.selectNodeContents(input)
    range.collapse(false)
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  }
})()`)

const testQuery = 'short follow-up'
for (const char of testQuery) {
  await dispatch('Input.dispatchKeyEvent', { text: char, type: 'char', unmodifiedText: char })
  await new Promise(r => setTimeout(r, 10))
}

await new Promise(r => setTimeout(r, 300))

await evaluate(`(() => {
  const viewport = document.querySelector('[data-slot="aui_thread-viewport"]')
  if (!viewport) return

  const timeline = []
  window.__SCROLL_TIMELINE__ = timeline
  const start = performance.now()

  const logEvent = (type, detail) => {
    timeline.push({
      clientHeight: viewport.clientHeight,
      detail,
      scrollHeight: viewport.scrollHeight,
      scrollTop: viewport.scrollTop,
      t: Math.round((performance.now() - start) * 10) / 10,
      type
    })
  }

  viewport.addEventListener('scroll', () => logEvent('scroll_event'))
  logEvent('initialized')
})()`)

console.log('Scroll jump diagnostic attached. Monitoring timeline...')
await new Promise(r => setTimeout(r, 1000))

const recordedTimeline = await evaluate(`JSON.stringify(window.__SCROLL_TIMELINE__ ?? [])`)
console.table(JSON.parse(recordedTimeline))

socket.close()
