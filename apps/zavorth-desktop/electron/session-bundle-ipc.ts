import { dialog, ipcMain } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import {
  type BundlePackInput,
  type PackedBundleResult,
  SessionBundleCompressorService
} from '../src/domain/session/SessionBundleCompressorService'
import {
  type OfflineQueueJob,
  type SessionBundlePayload
} from '../src/domain/session/SessionBundleModel'
import {
  type UniversalOfflineQueuePort,
  UniversalOfflineQueueService
} from '../src/domain/session/UniversalOfflineQueueService'

export interface SessionBundleIpcOptions {
  zavorthHome?: string
}

class DiskOfflineQueuePort implements UniversalOfflineQueuePort {
  constructor(private readonly queueFilePath: string) {}

  public load(): OfflineQueueJob[] {
    try {
      if (fs.existsSync(this.queueFilePath)) {
        const raw = fs.readFileSync(this.queueFilePath, 'utf8')
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed : []
      }
    } catch {
      // Non-fatal read failure
    }
    return []
  }

  public save(jobs: OfflineQueueJob[]): void {
    try {
      fs.mkdirSync(path.dirname(this.queueFilePath), { recursive: true })
      fs.writeFileSync(this.queueFilePath, JSON.stringify(jobs, null, 2), 'utf8')
    } catch {
      // Non-fatal write failure
    }
  }
}

export function registerSessionBundleIpc(options: SessionBundleIpcOptions = {}): void {
  const homeDir = options.zavorthHome ?? path.join(os.homedir(), '.zavorth')
  const queuePath = path.join(homeDir, 'queue', 'offline_jobs.json')
  const queuePort = new DiskOfflineQueuePort(queuePath)
  const queueService = new UniversalOfflineQueueService(queuePort)
  const compressor = new SessionBundleCompressorService()

  // 1. Export .zsession bundle
  ipcMain.handle(
    'zavorth:session:export-bundle',
    async (_event, payload: { bundleData: BundlePackInput; targetPath?: string }): Promise<{
      ok: boolean
      filePath?: string
      manifest?: PackedBundleResult['manifest']
      sha256Hash?: string
      error?: string
    }> => {
      try {
        if (!payload?.bundleData) {
          return { ok: false, error: 'Missing bundleData payload' }
        }

        let destination = payload.targetPath
        if (!destination) {
          const defaultFileName = `session_${payload.bundleData.sessionId}_${Date.now()}.zsession`
          const dialogResult = await dialog.showSaveDialog({
            title: 'Export Zavorth Session Bundle',
            defaultPath: defaultFileName,
            filters: [{ name: 'Zavorth Session Bundle', extensions: ['zsession'] }]
          })

          if (dialogResult.canceled || !dialogResult.filePath) {
            return { ok: false, error: 'Export canceled by user' }
          }
          destination = dialogResult.filePath
        }

        const packed = compressor.pack(payload.bundleData)
        fs.mkdirSync(path.dirname(destination), { recursive: true })
        fs.writeFileSync(destination, packed.compressedBytes)

        return {
          ok: true,
          filePath: destination,
          manifest: packed.manifest,
          sha256Hash: packed.sha256Hash
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 2. Import .zsession bundle
  ipcMain.handle(
    'zavorth:session:import-bundle',
    async (_event, payload?: { sourcePath?: string }): Promise<{
      ok: boolean
      filePath?: string
      payload?: SessionBundlePayload
      error?: string
    }> => {
      try {
        let sourcePath = payload?.sourcePath
        if (!sourcePath) {
          const dialogResult = await dialog.showOpenDialog({
            title: 'Import Zavorth Session Bundle',
            filters: [{ name: 'Zavorth Session Bundle', extensions: ['zsession'] }],
            properties: ['openFile']
          })

          if (dialogResult.canceled || !dialogResult.filePaths[0]) {
            return { ok: false, error: 'Import canceled by user' }
          }
          sourcePath = dialogResult.filePaths[0]
        }

        if (!fs.existsSync(sourcePath)) {
          return { ok: false, error: `Session bundle file not found: ${sourcePath}` }
        }

        const fileBytes = fs.readFileSync(sourcePath)
        const unpackedPayload = compressor.unpack(fileBytes)

        return {
          ok: true,
          filePath: sourcePath,
          payload: unpackedPayload
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 3. List offline queue jobs
  ipcMain.handle(
    'zavorth:queue:list-jobs',
    async (_event, payload?: { sessionId?: string }): Promise<{
      ok: boolean
      jobs?: OfflineQueueJob[]
      error?: string
    }> => {
      try {
        await queueService.reload()
        const jobs = queueService.listJobs(payload?.sessionId)
        return { ok: true, jobs }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 4. Enqueue offline message job
  ipcMain.handle(
    'zavorth:queue:enqueue-job',
    async (
      _event,
      payload: { sessionId: string; prompt: string; turnIndex?: number }
    ): Promise<{
      ok: boolean
      job?: OfflineQueueJob
      error?: string
    }> => {
      try {
        if (!payload?.sessionId || !payload?.prompt) {
          return { ok: false, error: 'sessionId and prompt are required' }
        }

        const job = await queueService.enqueue(payload)
        return { ok: true, job }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 5. Update job status
  ipcMain.handle(
    'zavorth:queue:update-job-status',
    async (
      _event,
      payload: { jobId: string; status: 'syncing' | 'delivered' | 'failed'; error?: string }
    ): Promise<{
      ok: boolean
      job?: OfflineQueueJob
      error?: string
    }> => {
      try {
        if (!payload?.jobId || !payload?.status) {
          return { ok: false, error: 'jobId and status are required' }
        }

        let updated: OfflineQueueJob
        if (payload.status === 'syncing') {
          updated = await queueService.markSyncing(payload.jobId)
        } else if (payload.status === 'delivered') {
          updated = await queueService.markDelivered(payload.jobId)
        } else {
          updated = await queueService.markFailed(payload.jobId, payload.error ?? 'Unknown sync failure')
        }

        return { ok: true, job: updated }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 6. Retry failed job
  ipcMain.handle(
    'zavorth:queue:retry-job',
    async (_event, payload: { jobId: string }): Promise<{
      ok: boolean
      job?: OfflineQueueJob
      error?: string
    }> => {
      try {
        if (!payload?.jobId) {
          return { ok: false, error: 'jobId is required' }
        }

        const job = await queueService.retry(payload.jobId)
        return { ok: true, job }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )

  // 7. Clear jobs
  ipcMain.handle(
    'zavorth:queue:clear-jobs',
    async (
      _event,
      payload?: { sessionId?: string; onlyCompleted?: boolean }
    ): Promise<{
      ok: boolean
      removedCount?: number
      error?: string
    }> => {
      try {
        const removedCount = await queueService.clear(payload?.sessionId, payload?.onlyCompleted ?? true)
        return { ok: true, removedCount }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        return { ok: false, error: message }
      }
    }
  )
}
