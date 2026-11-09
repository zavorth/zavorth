const response = await fetch('http://127.0.0.1:9222/json/list')
const targetList = await response.json()
const activePage = targetList.find(item => item.type === 'page' && item.url.startsWith('http'))

if (!activePage) {
  console.error('Active renderer page not found')
  process.exit(1)
}

const debuggerSocket = new WebSocket(activePage.webSocketDebuggerUrl)
let sequenceId = 0
const awaitingResponses = new Map()

debuggerSocket.addEventListener('message', event => {
  const payload = JSON.parse(event.data)
  if (payload.id != null && awaitingResponses.has(payload.id)) {
    awaitingResponses.get(payload.id)(payload)
    awaitingResponses.delete(payload.id)
  }
})

await new Promise(resolve => debuggerSocket.addEventListener('open', resolve))

function executeCdp(method, params = {}) {
  return new Promise(resolve => {
    const id = ++sequenceId
    awaitingResponses.set(id, resolve)
    debuggerSocket.send(JSON.stringify({ id, method, params }))
  })
}

await executeCdp('Page.enable')
await executeCdp('Page.reload', { ignoreCache: true })
console.log('Renderer reload triggered via CDP')

await new Promise(resolve => setTimeout(resolve, 200))
debuggerSocket.close()
