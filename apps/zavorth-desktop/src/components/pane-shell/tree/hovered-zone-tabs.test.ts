/**
 * Test suite: HoveredZoneTabs
 * Sovereign Zavorth Desktop Verification Contract
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'


describe('hovered zone retargets the tab verbs', () => {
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

    for (const id of ['workspace', 'session-tile:a', 'session-tile:b', 'session-tile:c']) {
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
        model.group(['workspace', 'session-tile:a'], { active: 'workspace', id: 'grp-main' }),
        model.group(['session-tile:b', 'session-tile:c'], { active: 'session-tile:b', id: 'grp-side' })
      ])
    )

    const activeOf = (id: string) => model.findGroup(tree.$layoutTree.get()!, id)?.active ?? null

    return { activeOf, model, tree }
  }

  it('⌘2 switches the HOVERED zone even while the other one holds focus', async () => {
    const { activeOf, tree } = await setup()

    tree.noteActiveTreeGroup('grp-main')
    tree.noteHoveredTreeGroup('grp-side')

    expect(tree.activateTreeTabSlot(2)).toBeTruthy()
    expect(activeOf('grp-side')).toBe('session-tile:c')
    expect(activeOf('grp-main')).toBe('workspace')

    tree.noteHoveredTreeGroup('grp-main')
    expect(tree.activateTreeTabSlot(2)).toBeTruthy()
    expect(activeOf('grp-main')).toBe('session-tile:a')
  })

  it('pointer off every zone defaults to the focused one', async () => {
    const { activeOf, tree } = await setup()

    tree.noteActiveTreeGroup('grp-side')
    tree.noteHoveredTreeGroup('grp-main')
    tree.noteHoveredTreeGroup(null)

    expect(tree.activateTreeTabSlot(2)).toBeTruthy()
    expect(activeOf('grp-side')).toBe('session-tile:c')
    expect(activeOf('grp-main')).toBe('workspace')
  })

  it('⌃Tab and the ⌘T / ⌘W family follow the same hovered zone', async () => {
    const { activeOf, model, tree } = await setup()

    tree.noteActiveTreeGroup('grp-main')
    tree.noteHoveredTreeGroup('grp-side')

    expect(tree.cycleTreeTabInFocusedZone(1)).toBeTruthy()
    expect(activeOf('grp-side')).toBe('session-tile:c')
    expect(activeOf('grp-main')).toBe('workspace')

    expect(tree.focusedSessionTabAnchor()).toBe('session-tile:c')

    expect(tree.closeFocusedSessionTab()).toBe(true)
    expect(model.allPaneIds(tree.$layoutTree.get()!)).not.toContain('session-tile:c')
    expect(model.allPaneIds(tree.$layoutTree.get()!)).toContain('workspace')
  })

  it('hovering non-pane chrome falls through to the focused zone', async () => {
    const { activeOf, tree } = await setup()

    tree.noteActiveTreeGroup('grp-side')
    tree.noteHoveredTreeGroup(null)

    expect(tree.activateTreeTabSlot(2)).toBeTruthy()
    expect(activeOf('grp-side')).toBe('session-tile:c')
    expect(tree.cycleTreeTabInFocusedZone(1)).toBeTruthy()
    expect(activeOf('grp-side')).toBe('session-tile:b')
  })

  it('falls through to the workspace zone with neither hover nor focus', async () => {
    const { activeOf, tree } = await setup()

    tree.noteActiveTreeGroup(null)
    tree.noteHoveredTreeGroup(null)

    expect(tree.activateTreeTabSlot(2)).toBeTruthy()
    expect(activeOf('grp-main')).toBe('session-tile:a')
    expect(activeOf('grp-side')).toBe('session-tile:b')
  })

  it('an ineligible hovered zone hands off instead of swallowing the key', async () => {
    const { activeOf, model, tree } = await setup()
    const { registry } = await import('@/contrib/registry')

    registry.register({ area: 'panes', data: { placement: 'right' }, id: 'files', render: () => null, title: 'files' })

    tree.$layoutTree.set(
      model.split('row', [
        model.group(['workspace', 'session-tile:a'], { active: 'workspace', id: 'grp-main' }),
        model.group(['files'], { active: 'files', id: 'grp-files' })
      ])
    )

    tree.noteActiveTreeGroup(null)
    tree.noteHoveredTreeGroup('grp-files')

    expect(tree.activateTreeTabSlot(2)).toBeTruthy()
    expect(activeOf('grp-main')).toBe('session-tile:a')
    expect(activeOf('grp-files')).toBe('files')
    expect(model.allPaneIds(tree.$layoutTree.get()!)).toContain('files')
  })
})
