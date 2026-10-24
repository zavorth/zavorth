/**
 * Test suite: TabCloseAffordance
 * Sovereign Zavorth Desktop Verification Contract
 */
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { registry } from '@/contrib/registry'

import { allPaneIds, group, split } from '../model'
import { $layoutTree } from '../store'

import { TreeGroup } from './tree-group'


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

const PANES: readonly (readonly [string, Record<string, unknown>])[] = [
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

  for (const [id, data] of PANES) {
    disposers.push(registry.register({ area: 'panes', data, id, render: () => null, title: id }))
  }
})

afterEach(() => {
  cleanup()
  disposers.splice(0).forEach(dispose => dispose())
})

function renderOneStrip() {
  $layoutTree.set(
    split('row', [
      group(
        PANES.map(([id]) => id),
        { active: 'workspace', id: 'grp-all' }
      ),
      group(['spacer'], { id: 'grp-spacer' })
    ])
  )

  const node = $layoutTree.get()!
  const zone = (node.type === 'split' ? node.children[0] : node) as never

  render(<TreeGroup node={zone} parentAxis="row" />)
}

const tabEl = (paneId: string) => document.querySelector<HTMLElement>(`[data-tree-tab="${paneId}"]`)

const hasCloseButton = (paneId: string) => Boolean(tabEl(paneId)?.querySelector('button[aria-label]'))

function middleClickCloses(paneId: string): boolean {
  const tab = tabEl(paneId)!
  fireEvent.pointerDown(tab, { button: 1 })
  fireEvent.pointerUp(tab, { button: 1 })

  return !allPaneIds($layoutTree.get()!).includes(paneId)
}

describe('a tab advertises exactly the close gesture it honors', () => {
  for (const [paneId] of PANES) {
    it(`${paneId}: ✕ presence conforms to middle-click`, () => {
      renderOneStrip()

      expect(tabEl(paneId)).toBeTruthy()

      const advertised = hasCloseButton(paneId)

      expect(advertised).toBe(middleClickCloses(paneId))
    })
  }
})
