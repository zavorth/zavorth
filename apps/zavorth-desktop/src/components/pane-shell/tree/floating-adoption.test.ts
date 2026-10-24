/**
 * Test suite: FloatingAdoption
 * Sovereign Zavorth Desktop Verification Contract
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'


describe('floating panes stay out of the layout tree', () => {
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
      data: { placement: 'main' },
      render: () => null
    })

    tree.declareDefaultTree(model.group(['workspace'], { id: 'grp-main' }))

    return { model, registry, tree }
  }

  it('does not adopt a floating pane, while still adopting a docked one', async () => {
    const { model, registry, tree } = await setup()

    registry.register({
      id: 'hud',
      area: 'panes',
      title: 'HUD',
      data: { placement: 'floating', anchor: 'top-right', width: '240px' },
      render: () => null
    })
    registry.register({
      id: 'files',
      area: 'panes',
      title: 'Files',
      data: { placement: 'right' },
      render: () => null
    })

    tree.watchContributedPanes()

    const ids = model.allPaneIds(tree.$layoutTree.get()!)

    expect(ids).not.toContain('hud')
    expect(ids).toContain('files')
  })

  it('keeps the main zone unsplit when only a floating pane registers', async () => {
    const { model, registry, tree } = await setup()

    registry.register({
      id: 'hud',
      area: 'panes',
      title: 'HUD',
      data: { placement: 'floating' },
      render: () => null
    })

    tree.watchContributedPanes()

    const root = tree.$layoutTree.get()!

    expect(root.type).toBe('group')
    expect(model.allPaneIds(root)).toEqual(['workspace'])
  })

  it('survives a registry change without ever adopting the floating pane', async () => {
    const { model, registry, tree } = await setup()

    registry.register({ id: 'hud', area: 'panes', data: { placement: 'floating' }, render: () => null })
    tree.watchContributedPanes()

    registry.register({ id: 'terminal', area: 'panes', data: { placement: 'bottom' }, render: () => null })

    const ids = model.allPaneIds(tree.$layoutTree.get()!)

    expect(ids).toContain('terminal')
    expect(ids).not.toContain('hud')
  })
})
