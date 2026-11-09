import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setPluginEnabled } from '@/contrib/plugins-store'
import { registry } from '@/contrib/registry'
import { allPaneIds, group, split } from './model'
import { $dismissedPanes, $layoutTree, closeTreePane } from './store'

vi.mock('@/contrib/plugins-store', () => ({ setPluginEnabled: vi.fn() }))
vi.mock('@/store/notifications', () => ({ notify: vi.fn() }))

const activeSubscriptions: (() => void)[] = []

function registerMockPluginPane(pluginId: string, paneId: string) {
  activeSubscriptions.push(
    registry.register({
      area: 'panes',
      data: { placement: 'main' },
      id: paneId,
      render: () => null,
      source: `plugin:${pluginId}`,
      title: paneId
    })
  )
}

beforeEach(() => {
  window.localStorage.clear()
  $dismissedPanes.set(new Set())
  vi.mocked(setPluginEnabled).mockReset()
})

afterEach(() => {
  activeSubscriptions.splice(0).forEach(unsubscribe => unsubscribe())
})

describe('PluginPaneDismissalPolicy', () => {
  it('dismisses individual pane without deactivating plugin when sibling panes remain contributed', () => {
    registerMockPluginPane('bots', 'bots:pane')
    registerMockPluginPane('bots', 'bots:routines')

    $layoutTree.set(
      split('row', [
        group(['workspace'], { active: 'workspace', id: 'g-main' }),
        group(['bots:pane'], { active: 'bots:pane', id: 'g-bots' }),
        group(['bots:routines'], { active: 'bots:routines', id: 'g-routines' })
      ])
    )

    closeTreePane('bots:routines')

    const remainingPanes = allPaneIds($layoutTree.get()!)
    expect(remainingPanes).not.toContain('bots:routines')
    expect(remainingPanes).toContain('bots:pane')
    expect($dismissedPanes.get()).toContain('bots:routines')
    expect(setPluginEnabled).not.toHaveBeenCalled()

    registerMockPluginPane('other', 'other:pane')
    expect(allPaneIds($layoutTree.get()!)).not.toContain('bots:routines')
  })

  it('triggers plugin deactivation when its sole contributing pane is closed', () => {
    registerMockPluginPane('single', 'single:pane')
    $layoutTree.set(group(['single:pane'], { active: 'single:pane', id: 'g-single' }))

    closeTreePane('single:pane')

    expect(setPluginEnabled).toHaveBeenCalledWith('single', false)
    expect(allPaneIds($layoutTree.get()!)).toContain('single:pane')
  })
})
