import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registry } from '@/contrib/registry'
import { allPaneIds, group, split } from '../model'
import { $layoutTree } from '../store'
import { TreeGroup } from './tree-group'

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', MockResizeObserver)
  vi.stubGlobal('CSS', { ...globalThis.CSS, escape: (val: string) => val })
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.setPointerCapture ??= () => undefined
  Element.prototype.releasePointerCapture ??= () => undefined
  HTMLElement.prototype.scrollIntoView ??= () => undefined
})

const activeDisposers: (() => void)[] = []

const TEST_PANE_CONFIGURATIONS: readonly (readonly [string, Record<string, unknown>])[] = [
  ['sessions', { hideOnly: true, placement: 'left' }],
  ['files', { placement: 'right' }],
  ['workspace', { placement: 'main', uncloseable: true }],
  ['session-tile:abc', { placement: 'main' }]
]

beforeEach(async () => {
  window.localStorage.clear()

  const { $dismissedPanes, $hiddenTreePanes } = await import('../store')
  $dismissedPanes.set(new Set())
  $hiddenTreePanes.set(new Set())

  for (const [id, data] of TEST_PANE_CONFIGURATIONS) {
    activeDisposers.push(
      registry.register({ area: 'panes', data, id, render: () => null, title: id })
    )
  }
})

afterEach(() => {
  cleanup()
  activeDisposers.splice(0).forEach(dispose => dispose())
})

function mountSingleGroupStrip() {
  $layoutTree.set(
    split('row', [
      group(
        TEST_PANE_CONFIGURATIONS.map(([id]) => id),
        { active: 'workspace', id: 'grp-all' }
      ),
      group(['spacer'], { id: 'grp-spacer' })
    ])
  )

  const rootNode = $layoutTree.get()!
  const targetGroup = (rootNode.type === 'split' ? rootNode.children[0] : rootNode) as never

  render(<TreeGroup node={targetGroup} parentAxis="row" />)
}

const findTabElement = (paneId: string) =>
  document.querySelector<HTMLElement>(`[data-tree-tab="${paneId}"]`)

const hasCloseAffordanceButton = (paneId: string): boolean =>
  Boolean(findTabElement(paneId)?.querySelector('button[aria-label]'))

function triggersCloseOnMiddleClick(paneId: string): boolean {
  const tab = findTabElement(paneId)!
  fireEvent.pointerDown(tab, { button: 1 })
  fireEvent.pointerUp(tab, { button: 1 })

  return !allPaneIds($layoutTree.get()!).includes(paneId)
}

describe('TabCloseAffordanceSymmetry', () => {
  for (const [paneId] of TEST_PANE_CONFIGURATIONS) {
    it(`aligns close affordance UI with middle-click behavior for [${paneId}]`, () => {
      mountSingleGroupStrip()

      expect(findTabElement(paneId)).toBeTruthy()

      const showsCloseButton = hasCloseAffordanceButton(paneId)
      expect(showsCloseButton).toBe(triggersCloseOnMiddleClick(paneId))
    })
  }
})
