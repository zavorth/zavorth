/**
 * Test suite: FocusedSessionTab
 * Sovereign Zavorth Desktop Verification Contract
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'


describe('focused chat zone drives the tab verbs', () => {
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

    for (const id of ['workspace', 'files', 'session-tile:a', 'session-tile:b']) {
      registry.register({
        area: 'panes',
        data: id === 'workspace' ? { placement: 'main', uncloseable: true } : { placement: 'main' },
        id,
        render: () => null,
        title: id
      })
    }

    tree.declareDefaultTree(
      model.split('row', [
        model.group(['workspace'], { active: 'workspace', id: 'grp-main' }),
        model.group(['session-tile:a', 'session-tile:b'], { active: 'session-tile:b', id: 'grp-side' })
      ])
    )

    return { model, tree }
  }

  it('⌘T anchors the new tab to the focused zone, not always the workspace', async () => {
    const { tree } = await setup()

    tree.noteActiveTreeGroup('grp-side')
    expect(tree.focusedSessionTabAnchor()).toBe('session-tile:b')

    tree.noteActiveTreeGroup('grp-main')
    expect(tree.focusedSessionTabAnchor()).toBe('workspace')
  })

  it('a non-chat zone (files/terminal focus) defaults to the workspace', async () => {
    const { model, tree } = await setup()

    tree.declareDefaultTree(
      model.split('row', [
        model.group(['workspace'], { active: 'workspace', id: 'grp-main' }),
        model.group(['files'], { active: 'files', id: 'grp-files' })
      ])
    )
    tree.noteActiveTreeGroup('grp-files')

    expect(tree.focusedSessionTabAnchor()).toBe('workspace')
    expect(tree.closeFocusedSessionTab()).toBe(false)
  })

  it('⌘W closes the focused zone active tab and leaves the workspace alone', async () => {
    const { model, tree } = await setup()

    tree.noteActiveTreeGroup('grp-side')
    expect(tree.closeFocusedSessionTab()).toBe(true)
    expect(model.allPaneIds(tree.$layoutTree.get()!)).not.toContain('session-tile:b')

    tree.noteActiveTreeGroup('grp-main')
    expect(tree.closeFocusedSessionTab()).toBe(false)
    expect(model.allPaneIds(tree.$layoutTree.get()!)).toContain('workspace')
  })

  it('⌘W and ⌃Tab serve a zone of preview/page tiles like any tab strip', async () => {
    const tree = await import('@/components/pane-shell/tree/store')
    const model = await import('@/components/pane-shell/tree/model')
    const { registry } = await import('@/contrib/registry')

    for (const id of ['workspace', 'preview-tile:url:x', 'route-tile:/skills']) {
      registry.register({
        area: 'panes',
        data: id === 'workspace' ? { placement: 'main', uncloseable: true } : { placement: 'main' },
        id,
        render: () => null,
        title: id
      })
    }

    const closed: string[] = []

    tree.registerPaneCloser('preview-tile:url:x', () => closed.push('preview-tile:url:x'))
    tree.declareDefaultTree(
      model.split('row', [
        model.group(['workspace'], { active: 'workspace', id: 'grp-main' }),
        model.group(['preview-tile:url:x', 'route-tile:/skills'], { active: 'preview-tile:url:x', id: 'grp-view' })
      ])
    )
    tree.noteActiveTreeGroup('grp-view')

    expect(tree.cycleTreeTabInFocusedZone(1)).toBe('route-tile:/skills')
    expect(tree.$layoutTree.get() && model.findGroup(tree.$layoutTree.get()!, 'grp-view')?.active).toBe(
      'route-tile:/skills'
    )

    tree.cycleTreeTabInFocusedZone(1)
    expect(tree.closeFocusedSessionTab()).toBe(true)
    expect(closed).toEqual(['preview-tile:url:x'])
  })
})
