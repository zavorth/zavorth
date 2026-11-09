import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('PaneShellHoverTabRetargeting', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.resetModules()
  })

  afterEach(() => {
    vi.resetModules()
  })

  async function initializeHarness() {
    const treeStore = await import('@/components/pane-shell/tree/store')
    const layoutModel = await import('@/components/pane-shell/tree/model')
    const { registry } = await import('@/contrib/registry')

    for (const paneId of ['workspace', 'session-tile:a', 'session-tile:b', 'session-tile:c']) {
      registry.register({
        area: 'panes',
        data: paneId === 'workspace' ? { placement: 'main', uncloseable: true } : { placement: 'main' },
        id: paneId,
        render: () => null,
        title: paneId
      })
    }

    treeStore.declareDefaultTree(
      layoutModel.split('row', [
        layoutModel.group(['workspace', 'session-tile:a'], { active: 'workspace', id: 'grp-main' }),
        layoutModel.group(['session-tile:b', 'session-tile:c'], { active: 'session-tile:b', id: 'grp-side' })
      ])
    )

    const resolveActive = (id: string) =>
      layoutModel.findGroup(treeStore.$layoutTree.get()!, id)?.active ?? null

    return { resolveActive, layoutModel, treeStore }
  }

  it('retargets tab activation slot to the hovered group when focus is held elsewhere', async () => {
    const { resolveActive, treeStore } = await initializeHarness()

    treeStore.noteActiveTreeGroup('grp-main')
    treeStore.noteHoveredTreeGroup('grp-side')

    expect(treeStore.activateTreeTabSlot(2)).toBeTruthy()
    expect(resolveActive('grp-side')).toBe('session-tile:c')
    expect(resolveActive('grp-main')).toBe('workspace')

    treeStore.noteHoveredTreeGroup('grp-main')
    expect(treeStore.activateTreeTabSlot(2)).toBeTruthy()
    expect(resolveActive('grp-main')).toBe('session-tile:a')
  })

  it('falls back seamlessly to focused group when pointer departs pane boundaries', async () => {
    const { resolveActive, treeStore } = await initializeHarness()

    treeStore.noteActiveTreeGroup('grp-side')
    treeStore.noteHoveredTreeGroup('grp-main')
    treeStore.noteHoveredTreeGroup(null)

    expect(treeStore.activateTreeTabSlot(2)).toBeTruthy()
    expect(resolveActive('grp-side')).toBe('session-tile:c')
    expect(resolveActive('grp-main')).toBe('workspace')
  })

  it('routes tab cycle and close operations to the active hovered context', async () => {
    const { resolveActive, layoutModel, treeStore } = await initializeHarness()

    treeStore.noteActiveTreeGroup('grp-main')
    treeStore.noteHoveredTreeGroup('grp-side')

    expect(treeStore.cycleTreeTabInFocusedZone(1)).toBeTruthy()
    expect(resolveActive('grp-side')).toBe('session-tile:c')
    expect(resolveActive('grp-main')).toBe('workspace')

    expect(treeStore.focusedSessionTabAnchor()).toBe('session-tile:c')
    expect(treeStore.closeFocusedSessionTab()).toBe(true)

    const remainingPanes = layoutModel.allPaneIds(treeStore.$layoutTree.get()!)
    expect(remainingPanes).not.toContain('session-tile:c')
    expect(remainingPanes).toContain('workspace')
  })

  it('delegates keystrokes cleanly to focused zone when resting on chrome headers', async () => {
    const { resolveActive, treeStore } = await initializeHarness()

    treeStore.noteActiveTreeGroup('grp-side')
    treeStore.noteHoveredTreeGroup(null)

    expect(treeStore.activateTreeTabSlot(2)).toBeTruthy()
    expect(resolveActive('grp-side')).toBe('session-tile:c')
    expect(treeStore.cycleTreeTabInFocusedZone(1)).toBeTruthy()
    expect(resolveActive('grp-side')).toBe('session-tile:b')
  })

  it('defaults to primary workspace zone when neither hover nor focus is asserted', async () => {
    const { resolveActive, treeStore } = await initializeHarness()

    treeStore.noteActiveTreeGroup(null)
    treeStore.noteHoveredTreeGroup(null)

    expect(treeStore.activateTreeTabSlot(2)).toBeTruthy()
    expect(resolveActive('grp-main')).toBe('session-tile:a')
    expect(resolveActive('grp-side')).toBe('session-tile:b')
  })

  it('bypasses non-tab pane targets to avoid swallowing valid global shortcuts', async () => {
    const { resolveActive, layoutModel, treeStore } = await initializeHarness()
    const { registry } = await import('@/contrib/registry')

    registry.register({
      area: 'panes',
      data: { placement: 'right' },
      id: 'files',
      render: () => null,
      title: 'files'
    })

    treeStore.$layoutTree.set(
      layoutModel.split('row', [
        layoutModel.group(['workspace', 'session-tile:a'], { active: 'workspace', id: 'grp-main' }),
        layoutModel.group(['files'], { active: 'files', id: 'grp-files' })
      ])
    )

    treeStore.noteActiveTreeGroup(null)
    treeStore.noteHoveredTreeGroup('grp-files')

    expect(treeStore.activateTreeTabSlot(2)).toBeTruthy()
    expect(resolveActive('grp-main')).toBe('session-tile:a')
    expect(resolveActive('grp-files')).toBe('files')
    expect(layoutModel.allPaneIds(treeStore.$layoutTree.get()!)).toContain('files')
  })
})
