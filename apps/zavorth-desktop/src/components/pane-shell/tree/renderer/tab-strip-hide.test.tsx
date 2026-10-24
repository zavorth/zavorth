/**
 * Test suite: TabStripHide
 * Sovereign Zavorth Desktop Verification Contract
 */
import { useStore } from '@nanostores/react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { registry } from '@/contrib/registry'

import { group, type GroupNode, split } from '../model'
import {
  $layoutTree,
  markCollapsePane,
  registerPaneCloser,
  setTreeGroupTabStrip,
  tabStripVisibleForGroup,
  toggleTargetZoneTabStrip
} from '../store'

import { TreeGroup } from './tree-group'

function LiveTreeGroup() {
  useStore($layoutTree)

  return <TreeGroup node={zoneAt(0)} parentAxis="column" />
}


class TestResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', TestResizeObserver)
  vi.stubGlobal('CSS', { ...globalThis.CSS, escape: (value: string) => value })
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.setPointerCapture ??= () => undefined
  Element.prototype.releasePointerCapture ??= () => undefined
  HTMLElement.prototype.scrollIntoView ??= () => undefined
})

const disposers: (() => void)[] = []

beforeEach(async () => {
  window.localStorage.clear()

  const { $dismissedPanes, $hiddenTreePanes } = await import('../store')
  $dismissedPanes.set(new Set())
  $hiddenTreePanes.set(new Set())

  for (const [id, data] of [
    ['workspace', { placement: 'main', uncloseable: true }],
    ['terminal', { placement: 'bottom' }]
  ] as const) {
    disposers.push(registry.register({ area: 'panes', data, id, render: () => null, title: id }))
  }

  markCollapsePane('terminal')
  registerPaneCloser('terminal', () => undefined)

  $layoutTree.set(split('column', [group(['workspace', 'terminal'], { active: 'terminal', id: 'grp-main' })]))
})

afterEach(() => {
  cleanup()
  disposers.splice(0).forEach(dispose => dispose())
})

const zoneAt = (index: number) => {
  const node = $layoutTree.get()!

  return (node.type === 'split' ? node.children[index] : node) as never
}

const groupNode = () => {
  const node = $layoutTree.get()!

  return (node.type === 'split' ? node.children[0] : node) as GroupNode
}

const tablist = () => globalThis.document.querySelector('[role="tablist"]')

const doubleTap = (target: Element) => {
  for (let i = 0; i < 2; i++) {
    fireEvent.pointerDown(target, { button: 0, clientX: 10, clientY: 10, pointerType: 'mouse' })
    fireEvent.pointerUp(window, { button: 0, clientX: 10, clientY: 10, pointerType: 'mouse' })
  }
}

describe('tab strip hide grammar', () => {
  it('no pointer gesture suppresses the strip', () => {
    render(<LiveTreeGroup />)

    doubleTap(globalThis.document.querySelector('[data-tree-tab="terminal"]')!)
    doubleTap(globalThis.document.querySelector('[data-zone-tabstrip="grp-main"]')!)

    expect(tablist()).toBeTruthy()
    expect(groupNode().tabStrip).toBeUndefined()
  })

  it('mounts and displays no strip at all for a zone set to never', () => {
    setTreeGroupTabStrip('grp-main', 'never')
    render(<LiveTreeGroup />)

    expect(tablist()).toBeNull()
  })

  it('the toggle command reaches a zone that has no chrome left to click', () => {
    setTreeGroupTabStrip('grp-main', 'never')
    expect(tabStripVisibleForGroup(groupNode())).toBe(false)

    expect(toggleTargetZoneTabStrip()).toBe('always')
    expect(tabStripVisibleForGroup(groupNode())).toBe(true)
  })
})
