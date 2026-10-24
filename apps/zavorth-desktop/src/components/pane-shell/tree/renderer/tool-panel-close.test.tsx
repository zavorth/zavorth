/**
 * Test suite: ToolPanelClose
 * Sovereign Zavorth Desktop Verification Contract
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { registry } from '@/contrib/registry'
import { stubMenuDomApis, stubResizeObserver } from '@/test/jsdom'

import { group, split } from '../model'
import {
  $layoutTree,
  declareDefaultTree,
  markCollapsePane,
  noteActiveTreeGroup,
  registerPaneCloser,
  setTreeGroupMinimized
} from '../store'

import { TreeGroup } from './tree-group'


beforeAll(() => {
  stubResizeObserver()
  stubMenuDomApis()
  vi.stubGlobal('CSS', { ...globalThis.CSS, escape: (value: string) => value })
})

const disposers: (() => void)[] = []

beforeEach(async () => {
  window.localStorage.clear()

  const { $dismissedPanes, $hiddenTreePanes } = await import('../store')
  $dismissedPanes.set(new Set())
  $hiddenTreePanes.set(new Set())

  for (const [id, data] of [
    ['workspace', { placement: 'main', uncloseable: true }],
    ['terminal', { placement: 'bottom' }],
    ['logs', { placement: 'bottom' }]
  ] as const) {
    disposers.push(registry.register({ area: 'panes', data, id, render: () => null, title: id }))
  }

  markCollapsePane('terminal')
  markCollapsePane('logs')
  registerPaneCloser('terminal', () => undefined)
  registerPaneCloser('logs', () => undefined)
})

afterEach(() => {
  cleanup()
  disposers.splice(0).forEach(dispose => dispose())
})

function openContextMenu(target: HTMLElement) {
  fireEvent.pointerDown(target, { button: 2, pointerType: 'mouse' })
  fireEvent.contextMenu(target, { button: 2 })
}

const zoneAt = (index: number) => {
  const node = $layoutTree.get()!

  return (node.type === 'split' ? node.children[index] : node) as never
}

const tabEl = (paneId: string) => document.querySelector<HTMLElement>(`[data-tree-tab="${paneId}"]`)

describe('right-clicking a tool panel tab', () => {
  it('offers Close when logs is STACKED with the terminal', async () => {
    declareDefaultTree(
      split('column', [
        group(['workspace'], { active: 'workspace', id: 'grp-main' }),
        group(['terminal', 'logs'], { active: 'logs', id: 'grp-tools' })
      ])
    )
    render(<TreeGroup node={zoneAt(1)} parentAxis="column" />)

    openContextMenu(tabEl('logs')!)

    expect(await screen.findByRole('menuitem', { name: /^close$/i })).toBeTruthy()
  })

  it('offers Close when logs is ALONE in its zone', async () => {
    declareDefaultTree(
      split('column', [
        group(['workspace'], { active: 'workspace', id: 'grp-main' }),
        group(['logs'], { active: 'logs', id: 'grp-logs' })
      ])
    )
    render(<TreeGroup node={zoneAt(1)} parentAxis="column" />)

    const tab = tabEl('logs')
    expect(tab).toBeTruthy()

    openContextMenu(tab!)

    expect(await screen.findByRole('menuitem', { name: /^close$/i })).toBeTruthy()
  })

  it('offers Close while the zone is MINIMIZED to its rail', async () => {
    declareDefaultTree(
      split('column', [
        group(['workspace'], { active: 'workspace', id: 'grp-main' }),
        group(['terminal', 'logs'], { active: 'logs', id: 'grp-tools' })
      ])
    )
    setTreeGroupMinimized('grp-tools', true)
    render(<TreeGroup node={zoneAt(1)} parentAxis="column" />)

    openContextMenu(tabEl('logs')!)

    expect(await screen.findByRole('menuitem', { name: /^close$/i })).toBeTruthy()
  })
})

describe('⌘W over a focused tool panel', () => {
  it('closes the logs tab and the toggle brings it back', async () => {
    const { closeActiveTab } = await import('@/app/chat/close-tab')
    const { allPaneIds } = await import('../model')
    const { revealTreePane, setPaneCollapsed } = await import('../store')

    declareDefaultTree(
      split('column', [
        group(['workspace'], { active: 'workspace', id: 'grp-main' }),
        group(['terminal', 'logs'], { active: 'logs', id: 'grp-tools' })
      ])
    )

    let open = true
    registerPaneCloser('logs', () => {
      open = false
      setPaneCollapsed('logs', true)
    })

    noteActiveTreeGroup('grp-tools')

    closeActiveTab()

    expect(allPaneIds($layoutTree.get()!)).not.toContain('logs')
    expect(open).toBe(false)

    open = true
    revealTreePane('logs')

    expect(allPaneIds($layoutTree.get()!)).toContain('logs')
  })

  it('leaves the uncloseable workspace zone to the chat rung', async () => {
    const { allPaneIds } = await import('../model')
    const { closeFocusedToolTab } = await import('../store')

    declareDefaultTree(
      split('column', [
        group(['workspace'], { active: 'workspace', id: 'grp-main' }),
        group(['logs'], { active: 'logs', id: 'grp-logs' })
      ])
    )

    noteActiveTreeGroup('grp-main')

    expect(closeFocusedToolTab()).toBe(false)
    expect(allPaneIds($layoutTree.get()!)).toContain('logs')
  })
})
