import * as crypto from 'node:crypto'
import { _electron as electron, type BrowserContext, type ElectronApplication } from '@playwright/test'

interface InternalPlaywrightInstance {
  __electronTracingPatched?: boolean
  _allContexts: () => BrowserContext[]
}

interface ApplicationWithContext extends ElectronApplication {
  _context?: BrowserContext
}

interface TracingHandle {
  start: (options?: Record<string, unknown>) => Promise<void>
  startChunk: (options?: Record<string, unknown>) => Promise<void>
}

const activeElectronContexts = new Set<BrowserContext>()
const nativeLaunch = electron.launch.bind(electron)

electron.launch = async (options: Parameters<typeof nativeLaunch>[0]): Promise<ElectronApplication> => {
  const application = await nativeLaunch(options)
  const context = (application as ApplicationWithContext)._context

  if (context) {
    activeElectronContexts.add(context)
    context.once('close', () => activeElectronContexts.delete(context))

    const playwrightInstance = (electron as unknown as { _playwright?: InternalPlaywrightInstance })._playwright
    if (playwrightInstance && !playwrightInstance.__electronTracingPatched) {
      playwrightInstance.__electronTracingPatched = true
      const originalContexts = playwrightInstance._allContexts.bind(playwrightInstance)
      playwrightInstance._allContexts = () => [...originalContexts(), ...activeElectronContexts]
    }

    const traceIdentifier = crypto.randomUUID()
    await context.tracing
      .start({
        screenshots: true,
        snapshots: true,
        sources: true
      })
      .catch(() => {})

    await context.tracing
      .startChunk({
        title: 'electron',
        name: traceIdentifier
      })
      .catch(() => {})

    const contextTracing = context.tracing as unknown as TracingHandle
    contextTracing.start = async (chunkOptions?: Record<string, unknown>) => {
      return contextTracing.startChunk(chunkOptions)
    }
  }

  return application
}
