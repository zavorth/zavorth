/**
 * Test suite: PaneShareMemory
 * Sovereign Zavorth Desktop Verification Contract
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { LayoutNode } from '@/components/pane-shell/tree/model'


describe('tile split-share memory across close/reopen', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.resetModules()
  })

  afterEach(() => {
    vi.resetModules()
  })

  async function setup() {
    const tree = await import('@/components/pane-shell/tree/store')
    const model = await import('@/components/pane-shell/tree/model')
    const { registry } = await import('@/contrib/registry')

    registry.register({
      id: 'workspace',
      area: 'panes',
      title: 'chat',
      data: { placement: 'main', uncloseable: true },
      render: () => null
    })

    const registerBrowser = () =>
      registry.register({
        id: 'preview-tile:url:browser',
        area: 'panes',
        title: 'Browser',
        data: { placement: 'main', dock: { pane: 'workspace', pos: 'right' } },
        render: () => null
      })

    tree.declareDefaultTree(model.group(['workspace'], { id: 'grp-main' }))
    tree.watchContributedPanes()

    return { model, registerBrowser, registry, tree }
  }

  function rowShares(root: LayoutNode) {
    if (root.type !== 'split') {
      throw new Error('expected a split root')
    }

    const total = root.weights.reduce((a, b) => a + b, 0)

    return root.weights.map(w => w / total)
  }

  it('first open splits the anchor evenly', async () => {
    const { registerBrowser, tree } = await setup()

    registerBrowser()

    expect(rowShares(tree.$layoutTree.get()!)).toEqual([0.5, 0.5])
  })

  it('reopening restores the share the pane was closed at', async () => {
    const { registerBrowser, tree } = await setup()

    const dispose = registerBrowser()

    const root = tree.$layoutTree.get()!

    if (root.type !== 'split') {
      throw new Error('expected a split root')
    }

    tree.setTreeSplitWeights(root.id, [3, 1])

    dispose()
    tree.removeTreePane('preview-tile:url:browser')
    expect(tree.$layoutTree.get()!.type).toBe('group')

    registerBrowser()

    const shares = rowShares(tree.$layoutTree.get()!)

    expect(shares[0]).toBeCloseTo(0.75)
    expect(shares[1]).toBeCloseTo(0.25)
  })

  it('a stacked tab records no share (its removal changes no geometry)', async () => {
    const { model, tree } = await setup()
    const { registry } = await import('@/contrib/registry')

    const dispose = registry.register({
      id: 'preview-tile:file:notes',
      area: 'panes',
      title: 'notes',
      data: { placement: 'main', dock: { pane: 'workspace', pos: 'center' } },
      render: () => null
    })

    expect(tree.$layoutTree.get()!.type).toBe('group')

    dispose()
    tree.removeTreePane('preview-tile:file:notes')

    registry.register({
      id: 'preview-tile:file:notes',
      area: 'panes',
      title: 'notes',
      data: { placement: 'main', dock: { pane: 'workspace', pos: 'right' } },
      render: () => null
    })

    expect(model.allPaneIds(tree.$layoutTree.get()!)).toContain('preview-tile:file:notes')
    expect(rowShares(tree.$layoutTree.get()!)).toEqual([0.5, 0.5])
  })
})
