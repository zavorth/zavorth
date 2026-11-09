import { spawn, type ChildProcess } from 'node:child_process'
import http from 'node:http'
import net from 'node:net'

import { loopbackTarget, PreviewReachRegistry, rewriteToLocalPort } from './preview-reach.ts'

const TARGET_HOST = process.argv[2] || 'root@127.0.0.1'
const DEFAULT_REMOTE_PORT = 5173

function allocateEphemeralPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probeServer = net.createServer()
    probeServer.unref()
    probeServer.on('error', reject)
    probeServer.listen(0, '127.0.0.1', () => {
      const addressInfo = probeServer.address() as net.AddressInfo
      probeServer.close(() => resolve(addressInfo.port))
    })
  })
}

const activeTunnels = new Map<string, ChildProcess>()

async function openRemoteForward(localPort: number, remotePort: number, remoteHost = '127.0.0.1'): Promise<void> {
  const tunnelSpec = `127.0.0.1:${localPort}:${remoteHost}:${remotePort}`
  const child = spawn(
    'ssh',
    ['-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-v', '-N', '-L', tunnelSpec, '--', TARGET_HOST],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  )

  activeTunnels.set(tunnelSpec, child)

  await new Promise<void>((resolve, reject) => {
    const timeoutHandle = setTimeout(() => reject(new Error('Remote port forwarding timed out')), 15_000)

    child.stderr?.on('data', chunk => {
      if (new RegExp(`Local forwarding listening on .* port ${localPort}\\b`).test(String(chunk))) {
        clearTimeout(timeoutHandle)
        resolve()
      }
    })

    child.on('exit', exitCode => {
      clearTimeout(timeoutHandle)
      reject(new Error(`SSH forward exited prematurely with code ${exitCode}`))
    })
  })
}

function probeHttpEndpoint(url: string): Promise<{ body: string; status: number }> {
  return new Promise((resolve, reject) => {
    const request = http.get(url, response => {
      let accumulator = ''
      response.setEncoding('utf8')
      response.on('data', chunk => {
        accumulator += chunk
      })
      response.on('end', () => resolve({ body: accumulator, status: response.statusCode ?? 0 }))
    })

    request.on('error', reject)
    request.setTimeout(5_000, () => {
      request.destroy(new Error('HTTP probe request timed out'))
    })
  })
}

async function runEndToEndVerification(): Promise<void> {
  const localPort = await allocateEphemeralPort()
  await openRemoteForward(localPort, DEFAULT_REMOTE_PORT)

  const registry = new PreviewReachRegistry()
  const candidateUrl = `http://localhost:${DEFAULT_REMOTE_PORT}`
  const target = loopbackTarget(candidateUrl)

  if (!target) {
    throw new Error('Failed to identify loopback target')
  }

  const proxiedUrl = rewriteToLocalPort(candidateUrl, localPort)
  const probeResponse = await probeHttpEndpoint(proxiedUrl)

  if (probeResponse.status < 200 || probeResponse.status >= 400) {
    throw new Error(`Probe failed with HTTP status ${probeResponse.status}`)
  }

  registry.destroy()
  for (const child of activeTunnels.values()) {
    child.kill()
  }
}

if (process.argv[1]?.endsWith('preview-reach.e2e.mts')) {
  runEndToEndVerification().catch(error => {
    console.error('preview-reach e2e failure:', error)
    process.exit(1)
  })
}
