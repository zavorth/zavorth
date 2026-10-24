/**
 * Test suite: PaneReload
 * Sovereign Zavorth Desktop Verification Contract
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'


describe('reloadTreePane', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.resetModules()
  })

  it('advances only the reloaded pane epoch and leaves the tree alone', async () => {
    const tree = await import('@/components/pane-shell/tree/store')
    const model = await import('@/components/pane-shell/tree/model')

    tree.declareDefaultTree(model.group(['workspace', 'files'], { active: 'workspace', id: 'grp-main' }))

    const before = tree.$layoutTree.get()

    tree.reloadTreePane('workspace')
    tree.reloadTreePane('workspace')

    expect(tree.$treePaneEpochs.get().workspace).toBe(2)
    expect(tree.$treePaneEpochs.get().files).toBeUndefined()
    expect(tree.$layoutTree.get()).toBe(before)
  })
})
