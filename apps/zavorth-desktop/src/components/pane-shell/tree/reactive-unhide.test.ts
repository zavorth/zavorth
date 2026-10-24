/**
 * Test suite: ReactiveUnhide
 * Sovereign Zavorth Desktop Verification Contract
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'


describe('reactive pane unhide', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.resetModules()
  })

  afterEach(() => {
    vi.resetModules()
  })

  async function setupWithFiles() {
    const tree = await import('@/components/pane-shell/tree/store')
    const layout = await import('@/store/layout')
    const model = await import('@/components/pane-shell/tree/model')
    const { registry } = await import('@/contrib/registry')

    for (const id of ['files', 'preview', 'review']) {
      registry.register({
        id,
        area: 'panes',
        title: id,
        data: { placement: 'right' },
        render: () => null
      })
    }

    tree.declareDefaultTree(
      model.split(
        'row',
        [
          model.group(['sessions'], { id: 'grp-sessions' }),
          model.group(['workspace'], { id: 'grp-main' }),
          model.split(
            'column',
            [
              model.split(
                'row',
                [
                  model.group(['review'], { id: 'grp-review' }),
                  model.group(['preview'], { id: 'grp-preview' }),
                  model.group(['files'], { id: 'grp-files' })
                ],
                [1, 1, 1.2],
                'spl-rail'
              ),
              model.group(['terminal'], { id: 'grp-terminal' })
            ],
            [1.6, 1],
            'spl-right'
          )
        ],
        [0.85, 3, 1.6]
      )
    )

    tree.bindTreeSideVisibility('right', layout.$fileBrowserOpen, layout.setFileBrowserOpen)

    return { tree, layout }
  }

  it('reactive unhide does NOT expand a user-collapsed side', async () => {
    const { tree, layout } = await setupWithFiles()

    tree.setTreePaneHidden('files', true)
    expect(tree.$hiddenTreePanes.get().has('files')).toBe(true)

    layout.setFileBrowserOpen(false)
    expect(layout.$fileBrowserOpen.get()).toBe(false)
    expect(tree.$collapsedTreeSides.get().has('right')).toBe(true)

    tree.setTreePaneHidden('files', false)

    expect(tree.$hiddenTreePanes.get().has('files')).toBe(false)

    expect(layout.$fileBrowserOpen.get()).toBe(false)
    expect(tree.$collapsedTreeSides.get().has('right')).toBe(true)
  })

  it('reactive HIDE (hidden=true) leaves the side flag alone', async () => {
    const { tree, layout } = await setupWithFiles()

    layout.setFileBrowserOpen(false)
    expect(tree.$collapsedTreeSides.get().has('right')).toBe(true)

    tree.setTreePaneHidden('files', true)

    expect(tree.$hiddenTreePanes.get().has('files')).toBe(true)
    expect(layout.$fileBrowserOpen.get()).toBe(false)
    expect(tree.$collapsedTreeSides.get().has('right')).toBe(true)
  })

  it('explicit setFileBrowserOpen still expands the side (user toggle)', async () => {
    const { tree, layout } = await setupWithFiles()

    layout.setFileBrowserOpen(false)
    expect(tree.$collapsedTreeSides.get().has('right')).toBe(true)

    layout.setFileBrowserOpen(true)
    expect(layout.$fileBrowserOpen.get()).toBe(true)
    expect(tree.$collapsedTreeSides.get().has('right')).toBe(false)
  })

  it('revealing a preview opens its column without flipping the file-tree toggle', async () => {
    const { tree, layout } = await setupWithFiles()

    layout.setFileBrowserOpen(false)
    expect(tree.$collapsedTreeSides.get().has('right')).toBe(true)

    tree.revealTreePane('preview')

    expect(tree.$collapsedTreeSides.get().has('right')).toBe(false)
    expect(layout.$fileBrowserOpen.get()).toBe(false)
  })

  it('opening the diff pane leaves the file tree closed', async () => {
    const { tree, layout } = await setupWithFiles()

    layout.setFileBrowserOpen(false)
    expect(tree.$collapsedTreeSides.get().has('right')).toBe(true)

    tree.revealTreePane('review')

    expect(tree.$collapsedTreeSides.get().has('right')).toBe(false)
    expect(layout.$fileBrowserOpen.get()).toBe(false)
  })

  it('reactive unhide does not invoke the right side opener directly', async () => {
    const { tree, layout } = await setupWithFiles()

    const openerSpy = vi.fn()
    tree.bindTreeSideVisibility('right', layout.$fileBrowserOpen, openerSpy)

    layout.setFileBrowserOpen(false)
    expect(tree.$collapsedTreeSides.get().has('right')).toBe(true)

    tree.setTreePaneHidden('files', true)
    expect(tree.$hiddenTreePanes.get().has('files')).toBe(true)

    openerSpy.mockClear()

    tree.setTreePaneHidden('files', false)

    expect(tree.$hiddenTreePanes.get().has('files')).toBe(false)
    expect(openerSpy).not.toHaveBeenCalled()
  })
})
