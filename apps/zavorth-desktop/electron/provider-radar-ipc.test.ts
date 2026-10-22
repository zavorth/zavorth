import { describe, expect, it, vi, beforeEach } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { registerProviderRadarIpc } from './provider-radar-ipc'

const mockHandlers = new Map<string, Function>()

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, listener: Function) => {
      mockHandlers.set(channel, listener)
    }
  }
}))

describe('provider-radar-ipc', () => {
  let tempDir: string

  beforeEach(() => {
    mockHandlers.clear()
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-radar-test-'))
  })

  it('registers all radar and model folder IPC channels', () => {
    registerProviderRadarIpc({ zavorthHome: tempDir })
    expect(mockHandlers.has('zavorth:radar:probe-provider')).toBe(true)
    expect(mockHandlers.has('zavorth:radar:get-snapshots')).toBe(true)
    expect(mockHandlers.has('zavorth:radar:probe-all')).toBe(true)
    expect(mockHandlers.has('zavorth:model-folders:list')).toBe(true)
    expect(mockHandlers.has('zavorth:model-folders:save')).toBe(true)
    expect(mockHandlers.has('zavorth:model-folders:delete')).toBe(true)
    expect(mockHandlers.has('zavorth:model-folders:assign-model')).toBe(true)
    expect(mockHandlers.has('zavorth:model-folders:unassign-model')).toBe(true)
  })

  it('lists default smart folders when initialized', async () => {
    registerProviderRadarIpc({ zavorthHome: tempDir })
    const listHandler = mockHandlers.get('zavorth:model-folders:list')!
    const res = await listHandler()
    expect(res.ok).toBe(true)
    expect(res.folders.length).toBeGreaterThanOrEqual(4)
    expect(res.folders.some((f: { id: string }) => f.id === 'fast-editing')).toBe(true)
    expect(res.folders.some((f: { id: string }) => f.id === 'deep-reasoning')).toBe(true)
  })

  it('saves, assigns and deletes custom model folders', async () => {
    registerProviderRadarIpc({ zavorthHome: tempDir })
    const saveHandler = mockHandlers.get('zavorth:model-folders:save')!
    const assignHandler = mockHandlers.get('zavorth:model-folders:assign-model')!
    const unassignHandler = mockHandlers.get('zavorth:model-folders:unassign-model')!
    const deleteHandler = mockHandlers.get('zavorth:model-folders:delete')!

    // 1. Save new folder
    const saveRes = await saveHandler(null, {
      folder: {
        id: 'coding-assistants',
        name: 'Coding Assistants',
        modelIds: ['claude-3-5-sonnet']
      }
    })
    expect(saveRes.ok).toBe(true)
    expect(saveRes.folder.name).toBe('Coding Assistants')

    // 2. Assign model
    const assignRes = await assignHandler(null, {
      folderId: 'coding-assistants',
      modelId: 'gpt-4o'
    })
    expect(assignRes.ok).toBe(true)
    expect(assignRes.folder.modelIds).toEqual(['claude-3-5-sonnet', 'gpt-4o'])

    // 3. Unassign model
    const unassignRes = await unassignHandler(null, {
      folderId: 'coding-assistants',
      modelId: 'claude-3-5-sonnet'
    })
    expect(unassignRes.ok).toBe(true)
    expect(unassignRes.folder.modelIds).toEqual(['gpt-4o'])

    // 4. Delete folder
    const delRes = await deleteHandler(null, { id: 'coding-assistants' })
    expect(delRes.ok).toBe(true)
  })

  it('probes a provider and records latency metrics', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200
    })
    vi.stubGlobal('fetch', mockFetch)

    registerProviderRadarIpc({ zavorthHome: tempDir })
    const probeHandler = mockHandlers.get('zavorth:radar:probe-provider')!
    const snapshotsHandler = mockHandlers.get('zavorth:radar:get-snapshots')!

    const res = await probeHandler(null, { providerId: 'openai' })
    expect(res.ok).toBe(true)
    expect(res.metric.providerId).toBe('openai')
    expect(res.metric.status).toBe('optimal')

    const snaps = await snapshotsHandler()
    expect(snaps.ok).toBe(true)
    expect(snaps.metrics.some((m: { providerId: string }) => m.providerId === 'openai')).toBe(true)
  })
})
