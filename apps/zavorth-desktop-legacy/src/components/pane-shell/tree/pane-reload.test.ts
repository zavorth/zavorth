import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('reloadTreePane lifecycle', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.resetModules()
  })

  it('increments target pane reload epoch without destabilizing overall layout topology', async () => {
    const treeStore = await import('@/components/pane-shell/tree/store')
    const layoutModel = await import('@/components/pane-shell/tree/model')

    treeStore.declareDefaultTree(
      layoutModel.group(['workspace', 'files'], { active: 'workspace', id: 'grp-main' })
    )

    const initialTreeSnapshot = treeStore.$layoutTree.get()

    treeStore.reloadTreePane('workspace')
    treeStore.reloadTreePane('workspace')

    expect(treeStore.$treePaneEpochs.get().workspace).toBe(2)
    expect(treeStore.$treePaneEpochs.get().files).toBeUndefined()
    expect(treeStore.$layoutTree.get()).toBe(initialTreeSnapshot)
  })
})
