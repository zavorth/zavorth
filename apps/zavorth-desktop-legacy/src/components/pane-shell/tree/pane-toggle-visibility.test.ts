import { atom } from 'nanostores'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registry } from '@/contrib/registry'
import { group, split } from './model'
import {
  $dismissedPanes,
  $hiddenTreePanes,
  $layoutTree,
  bindPaneVisibility,
  isPaneVisible,
  setTreeGroupMinimized,
  togglePaneVisible
} from './store'

const activeSubscriptions: (() => void)[] = []

function attachStoreVisibilityBinding(paneId: string, stateAtom: ReturnType<typeof atom<boolean>>) {
  bindPaneVisibility(
    paneId,
    stateAtom,
    () => stateAtom.set(false),
    () => stateAtom.set(true)
  )
}

beforeEach(() => {
  window.localStorage.clear()
  $dismissedPanes.set(new Set())
  $hiddenTreePanes.set(new Set())

  const configurations = [
    ['workspace', { placement: 'main', uncloseable: true }],
    ['files', { placement: 'right' }],
    ['review', { placement: 'right' }]
  ] as const

  for (const [id, data] of configurations) {
    activeSubscriptions.push(
      registry.register({ area: 'panes', data, id, render: () => null, title: id })
    )
  }
})

afterEach(() => {
  activeSubscriptions.splice(0).forEach(unsubscribe => unsubscribe())
})

describe('PaneVisibilitySynchronization', () => {
  describe('stacked tab behind sibling foreground', () => {
    it('brings obscured tab forward on direct invocation without requiring redundant triggers', () => {
      $layoutTree.set(
        split('row', [
          group(['workspace'], { active: 'workspace', id: 'g-main' }),
          group(['files', 'review'], { active: 'files', id: 'g-right' })
        ])
      )

      const reviewState = atom(true)
      attachStoreVisibilityBinding('review', reviewState)

      expect(isPaneVisible('review')).toBe(false)

      togglePaneVisible('review')

      expect(isPaneVisible('review')).toBe(true)
    })
  })

  describe('pane located in minimized sidebar group', () => {
    it('restores minimized group on first toggle activation', () => {
      $layoutTree.set(
        split('row', [
          group(['workspace'], { active: 'workspace', id: 'g-main' }),
          group(['files'], { active: 'files', id: 'g-files' })
        ])
      )

      const filesState = atom(true)
      attachStoreVisibilityBinding('files', filesState)
      setTreeGroupMinimized('g-files', true)

      expect(isPaneVisible('files')).toBe(false)

      togglePaneVisible('files')

      expect(isPaneVisible('files')).toBe(true)
    })
  })

  describe('toggle cycle consistency', () => {
    it('synchronizes pane visibility states cleanly across opening and closing cycles', () => {
      $layoutTree.set(
        split('row', [
          group(['workspace'], { active: 'workspace', id: 'g-main' }),
          group(['files'], { active: 'files', id: 'g-files' })
        ])
      )

      const filesState = atom(true)
      attachStoreVisibilityBinding('files', filesState)

      expect(isPaneVisible('files')).toBe(true)

      togglePaneVisible('files')

      expect(filesState.get()).toBe(false)
      expect(isPaneVisible('files')).toBe(false)

      togglePaneVisible('files')

      expect(filesState.get()).toBe(true)
      expect(isPaneVisible('files')).toBe(true)
    })
  })
})
