import { describe, expect, it, vi, beforeEach } from 'vitest'
import {
  $modelFolders,
  $selectedFolderId,
  $selectedFolder,
  loadModelFolders,
  saveModelFolder,
  deleteModelFolder,
  assignModelToFolder,
  unassignModelFromFolder
} from './model-folders'

describe('model-folders store', () => {
  beforeEach(() => {
    $modelFolders.set([])
    $selectedFolderId.set(null)
    vi.restoreAllMocks()
  })

  it('selects folder dynamically when folder ID changes', () => {
    $modelFolders.set([
      {
        id: 'fast',
        name: 'Fast Models',
        modelIds: ['claude-3-5-haiku'],
        order: 1,
        createdAt: '2026-10-22T00:00:00.000Z',
        updatedAt: '2026-10-22T00:00:00.000Z'
      },
      {
        id: 'reasoning',
        name: 'Reasoning Models',
        modelIds: ['deepseek-r1'],
        order: 2,
        createdAt: '2026-10-22T00:00:00.000Z',
        updatedAt: '2026-10-22T00:00:00.000Z'
      }
    ])

    $selectedFolderId.set('fast')
    expect($selectedFolder.get()?.name).toBe('Fast Models')

    $selectedFolderId.set('reasoning')
    expect($selectedFolder.get()?.name).toBe('Reasoning Models')
  })

  it('saves and assigns models to folders via bridge', async () => {
    const fakeBridge = {
      modelFolders: {
        save: vi.fn().mockResolvedValue({
          ok: true,
          folder: {
            id: 'writing',
            name: 'Writing',
            modelIds: ['gpt-4o'],
            order: 1,
            createdAt: '2026-10-22T00:00:00.000Z',
            updatedAt: '2026-10-22T00:00:00.000Z'
          }
        }),
        assignModel: vi.fn().mockResolvedValue({
          ok: true,
          folder: {
            id: 'writing',
            name: 'Writing',
            modelIds: ['gpt-4o', 'claude-3-5-sonnet'],
            order: 1,
            createdAt: '2026-10-22T00:00:00.000Z',
            updatedAt: '2026-10-22T00:00:00.000Z'
          }
        })
      }
    }
    vi.stubGlobal('window', { zavorthDesktop: fakeBridge })

    const saved = await saveModelFolder({ name: 'Writing', modelIds: ['gpt-4o'] })
    expect(saved?.id).toBe('writing')
    expect($modelFolders.get()).toHaveLength(1)

    const assigned = await assignModelToFolder('writing', 'claude-3-5-sonnet')
    expect(assigned).toBe(true)
    expect($modelFolders.get()[0].modelIds).toContain('claude-3-5-sonnet')
  })
})
