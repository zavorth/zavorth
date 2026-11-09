const targets = await (await fetch('http://127.0.0.1:9222/json/list')).json()
const pageTarget = targets.find(item => item.type === 'page' && item.url.startsWith('http'))

if (!pageTarget) {
  console.error('Active page target unavailable')
  process.exit(1)
}

const socket = new WebSocket(pageTarget.webSocketDebuggerUrl)
let counter = 0
const pending = new Map()

socket.addEventListener('message', ev => {
  const parsed = JSON.parse(ev.data)
  if (parsed.id != null && pending.has(parsed.id)) {
    pending.get(parsed.id)(parsed)
    pending.delete(parsed.id)
  }
})

await new Promise(res => socket.addEventListener('open', res))

const invoke = (method, params = {}) =>
  new Promise(res => {
    const id = ++counter
    pending.set(id, res)
    socket.send(JSON.stringify({ id, method, params }))
  })

const response = await invoke('Runtime.evaluate', {
  expression: `JSON.stringify({
    assistantMessages: document.querySelectorAll('[data-slot="aui_assistant-message-root"]').length,
    composerReady: !!document.querySelector('[data-slot="composer-rich-input"]'),
    isStreaming: !!document.querySelector('[aria-label*="Stop"]'),
    threadClientHeight: document.querySelector('[data-slot="aui_thread-viewport"]')?.clientHeight ?? null,
    threadScrollHeight: document.querySelector('[data-slot="aui_thread-viewport"]')?.scrollHeight ?? null,
    threadScrollTop: document.querySelector('[data-slot="aui_thread-viewport"]')?.scrollTop ?? null,
    title: document.title,
    totalDomElements: document.querySelectorAll('*').length,
    turnPairs: document.querySelectorAll('[data-slot="aui_turn-pair"]').length,
    url: location.href,
    userMessages: document.querySelectorAll('[data-message-role="user"], [data-slot="aui_user-message-root"]').length
  })`,
  returnByValue: true
})

console.log(JSON.parse(response.result?.result?.value ?? '{}'))
socket.close()
