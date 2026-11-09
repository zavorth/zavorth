import { WebSocket } from 'ws'

const CDP_PORT = Number(process.env.CDP_PORT ?? 9222)

async function connectToActiveInstance() {
  const targetList = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()
  const pageTarget = targetList.find(target => target.type === 'page' && !/devtools/.test(target.url))

  if (!pageTarget) {
    throw new Error(`No active page target discovered on port ${CDP_PORT}`)
  }

  const socket = new WebSocket(pageTarget.webSocketDebuggerUrl, { maxPayload: 256 * 1024 * 1024 })
  await new Promise((resolve, reject) => {
    socket.once('open', resolve)
    socket.once('error', reject)
  })

  let sequence = 0
  const pendingCalls = new Map()

  socket.on('message', buffer => {
    const payload = JSON.parse(buffer)
    if (payload.id && pendingCalls.has(payload.id)) {
      const { reject, resolve } = pendingCalls.get(payload.id)
      pendingCalls.delete(payload.id)
      payload.error ? reject(new Error(payload.error.message)) : resolve(payload.result)
    }
  })

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++sequence
      pendingCalls.set(id, { reject, resolve })
      socket.send(JSON.stringify({ id, method, params }))
    })

  const evaluate = async code => {
    const response = await send('Runtime.evaluate', {
      awaitPromise: true,
      expression: code,
      returnByValue: true
    })
    if (response?.exceptionDetails) {
      throw new Error(response.exceptionDetails.text || 'CDP evaluation exception')
    }
    return response?.result?.value
  }

  return { close: () => socket.close(), evaluate, send }
}

const [action = 'status', parameter] = process.argv.slice(2)

async function main() {
  const client = await connectToActiveInstance()

  try {
    if (action === 'status') {
      const summary = await client.evaluate(`({
        composerInputFound: Boolean(document.querySelector('[data-slot="composer-rich-input"]')),
        sessionCount: document.querySelectorAll('[data-slot="row-button"]').length,
        title: document.title,
        url: location.href
      })`)
      console.log('Zavorth Desktop Instance State:\n', summary)
    } else if (action === 'eval' && parameter) {
      console.log(await client.evaluate(parameter))
    } else {
      console.log(`Action '${action}' executed.`)
    }
  } finally {
    client.close()
  }
}

main().catch(err => {
  console.error('live-drive failure:', err)
  process.exit(1)
})
