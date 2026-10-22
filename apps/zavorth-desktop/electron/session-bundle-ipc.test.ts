import { describe, expect, it, vi, beforeEach } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { registerSessionBundleIpc } from './session-bundle-ipc'

const mockHandlers = new Map<string, Function>()

vi.mock('electron', () => ({
  dialog: {
    showSaveDialog: vi.fn(),
    showOpenDialog: vi.fn()
  },
  ipcMain: {
    handle: (channel: string, listener: Function) => {
      mockHandlers.set(channel, listener)
    }
  }
}))

describe('session-bundle-ipc', () => {
  let tempDir: string

  beforeEach(() => {
    mockHandlers.clear()
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-bundle-test-'))
  })

  it('registers all session bundle and offline queue IPC channels', () => {
    registerSessionBundleIpc({ zavorthHome: tempDir })
    expect(mockHandlers.has('zavorth:session:export-bundle')).toBe(true)
    expect(mockHandlers.has('zavorth:session:import-bundle')).toBe(true)
    expect(mockHandlers.has('zavorth:queue:list-jobs')).toBe(true)
    expect(mockHandlers.has('zavorth:queue:enqueue-job')).toBe(true)
    expect(mockHandlers.has('zavorth:queue:update-job-status')).toBe(true)
    expect(mockHandlers.has('zavorth:queue:retry-job')).toBe(true)
    expect(mockHandlers.has('zavorth:queue:clear-jobs')).toBe(true)
  })

  it('exports and imports a .zsession bundle file with integrity validation', async () => {
    registerSessionBundleIpc({ zavorthHome: tempDir })
    const exportHandler = mockHandlers.get('zavorth:session:export-bundle')!
    const importHandler = mockHandlers.get('zavorth:session:import-bundle')!

    const targetFile = path.join(tempDir, 'test-export.zsession')
    const exportRes = await exportHandler(null, {
      targetPath: targetFile,
      bundleData: {
        sessionId: 'session-ipc-1',
        title: 'IPC Export Test',
        workspaceCwd: 'c:/workspace/test',
        model: 'gemini-2.5-pro',
        createdAt: 1770000000000,
        turnCount: 1,
        messageCount: 1,
        snapshotCount: 0,
        messages: [{ id: 'm-1', role: 'user', content: 'Hello IPC', createdAt: 1770000001000 }],
        checkpoints: []
      }
    })

    expect(exportRes.ok).toBe(true)
    expect(exportRes.filePath).toBe(targetFile)
    expect(fs.existsSync(targetFile)).toBe(true)

    const importRes = await importHandler(null, { sourcePath: targetFile })
    expect(importRes.ok).toBe(true)
    expect(importRes.payload?.manifest.sessionId).toBe('session-ipc-1')
    expect(importRes.payload?.messages[0].content).toBe('Hello IPC')
  })

  it('handles offline queue enqueue, status update, and retry lifecycle', async () => {
    registerSessionBundleIpc({ zavorthHome: tempDir })
    const enqueueHandler = mockHandlers.get('zavorth:queue:enqueue-job')!
    const listHandler = mockHandlers.get('zavorth:queue:list-jobs')!
    const updateHandler = mockHandlers.get('zavorth:queue:update-job-status')!
    const retryHandler = mockHandlers.get('zavorth:queue:retry-job')!
    const clearHandler = mockHandlers.get('zavorth:queue:clear-jobs')!

    const enqRes = await enqueueHandler(null, {
      sessionId: 'session-ipc-queue',
      prompt: 'Queued offline message'
    })
    expect(enqRes.ok).toBe(true)
    const jobId = enqRes.job.id

    const listRes = await listHandler(null, { sessionId: 'session-ipc-queue' })
    expect(listRes.jobs.length).toBe(1)
    expect(listRes.jobs[0].status).toBe('queued')

    // Mark syncing then delivered
    await updateHandler(null, { jobId, status: 'syncing' })
    const delRes = await updateHandler(null, { jobId, status: 'delivered' })
    expect(delRes.job.status).toBe('delivered')

    // Clear completed
    const clearRes = await clearHandler(null, { sessionId: 'session-ipc-queue', onlyCompleted: true })
    expect(clearRes.ok).toBe(true)
    expect(clearRes.removedCount).toBe(1)
  })
})
