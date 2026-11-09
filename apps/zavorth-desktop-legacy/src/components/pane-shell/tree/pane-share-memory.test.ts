import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LayoutNode } from '@/components/pane-shell/tree/model'

describe('PaneShellSplitMemoryPersistence', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.resetModules()
  })

  afterEach(() => {
    vi.resetModules()
  })

  async function initializeWorkspaceHarness() {
    const treeStore = await import('@/components/pane-shell/tree/store')
    const layoutModel = await import('@/components/pane-shell/tree/model')
    const { registry } = await import('@/contrib/registry')

    registry.register({
      id: 'workspace',
      area: 'panes',
      title: 'chat',
      data: { placement: 'main', uncloseable: true },
      render: () => null
    })

    const attachPreviewSurface = () =>
      registry.register({
        id: 'preview-tile:url:browser',
        area: 'panes',
        title: 'Browser',
        data: { placement: 'main', dock: { pane: 'workspace', pos: 'right' } },
        render: () => null
      })

    treeStore.declareDefaultTree(layoutModel.group(['workspace'], { id: 'grp-main' }))
    treeStore.watchContributedPanes()

    return { layoutModel, attachPreviewSurface, registry, treeStore }
  }

  function extractSplitFractions(root: LayoutNode): number[] {
    if (root.type !== 'split') {
      throw new Error('Split root expected in layout tree')
    }

    const weightSum = root.weights.reduce((sum, w) => sum + w, 0)
    return root.weights.map(weight => weight / weightSum)
  }

  it('initializes split layout with even proportions on initial attachment', async () => {
    const { attachPreviewSurface, treeStore } = await initializeWorkspaceHarness()

    attachPreviewSurface()

    expect(extractSplitFractions(treeStore.$layoutTree.get()!)).toEqual([0.5, 0.5])
  })

  it('restores remembered proportion across closure and subsequent reopening', async () => {
    const { attachPreviewSurface, treeStore } = await initializeWorkspaceHarness()

    const releaseSurface = attachPreviewSurface()
    const activeRoot = treeStore.$layoutTree.get()!

    if (activeRoot.type !== 'split') {
      throw new Error('Split root expected in layout tree')
    }

    treeStore.setTreeSplitWeights(activeRoot.id, [3, 1])

    releaseSurface()
    treeStore.removeTreePane('preview-tile:url:browser')
    expect(treeStore.$layoutTree.get()!.type).toBe('group')

    attachPreviewSurface()

    const updatedFractions = extractSplitFractions(treeStore.$layoutTree.get()!)
    expect(updatedFractions[0]).toBeCloseTo(0.75)
    expect(updatedFractions[1]).toBeCloseTo(0.25)
  })

  it('falls back to standard split defaults when previous state was stacked without split seams', async () => {
    const { layoutModel, treeStore } = await initializeWorkspaceHarness()
    const { registry } = await import('@/contrib/registry')

    const releaseStackedNote = registry.register({
      id: 'preview-tile:file:notes',
      area: 'panes',
      title: 'notes',
      data: { placement: 'main', dock: { pane: 'workspace', pos: 'center' } },
      render: () => null
    })

    expect(treeStore.$layoutTree.get()!.type).toBe('group')

    releaseStackedNote()
    treeStore.removeTreePane('preview-tile:file:notes')

    registry.register({
      id: 'preview-tile:file:notes',
      area: 'panes',
      title: 'notes',
      data: { placement: 'main', dock: { pane: 'workspace', pos: 'right' } },
      render: () => null
    })

    expect(layoutModel.allPaneIds(treeStore.$layoutTree.get()!)).toContain('preview-tile:file:notes')
    expect(extractSplitFractions(treeStore.$layoutTree.get()!)).toEqual([0.5, 0.5])
  })
})
