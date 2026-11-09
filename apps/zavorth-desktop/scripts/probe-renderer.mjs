const targetList = await (await fetch('http://127.0.0.1:9222/json/list')).json()
const pageTarget = targetList.find(target => target.type === 'page' && target.url.startsWith('http'))

if (!pageTarget) {
  console.error('No suitable renderer target found')
  process.exit(1)
}

const clientSocket = new WebSocket(pageTarget.webSocketDebuggerUrl)
let requestIndex = 0
const activeHandlers = new Map()

clientSocket.addEventListener('message', event => {
  const payload = JSON.parse(event.data)
  if (payload.id != null && activeHandlers.has(payload.id)) {
    activeHandlers.get(payload.id)(payload)
    activeHandlers.delete(payload.id)
  }
})

await new Promise(resolve => clientSocket.addEventListener('open', resolve))

const dispatch = (method, params = {}) =>
  new Promise(resolve => {
    const id = ++requestIndex
    activeHandlers.set(id, resolve)
    clientSocket.send(JSON.stringify({ id, method, params }))
  })

const evaluation = await dispatch('Runtime.evaluate', {
  expression: `({
    bodySnippet: document.body.innerText.slice(0, 300),
    bootStageMarker: (document.querySelector('[data-slot*="boot"]')?.getAttribute('data-slot')) ?? null,
    hasActiveComposer: !!document.querySelector('[data-slot="composer-rich-input"]'),
    recordedErrors: window.__errors?.length ?? null,
    rootChildrenCount: document.getElementById('root')?.children.length ?? 0,
    rootSnippet: (document.getElementById('root')?.innerHTML ?? '').slice(0, 300),
    title: document.title,
    url: location.href
  })`,
  returnByValue: true
})

console.log('Renderer state snapshot:', JSON.stringify(evaluation, null, 2))
clientSocket.close()
