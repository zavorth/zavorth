import { describe, expect, it } from 'vitest'
import { shouldIgnorePlaybackHotkey } from './playback-hotkey'

function buildSpaceEvent(target: Element | null, defaultPrevented = false) {
  return { code: 'Space', defaultPrevented, key: ' ', target } as unknown as KeyboardEvent
}

describe('shouldIgnorePlaybackHotkey policy', () => {
  it('triggers playback on Space key when focus rests on neutral background elements', () => {
    expect(shouldIgnorePlaybackHotkey(buildSpaceEvent(document.body), document.body)).toBe(false)
  })

  it('bypasses playback on Space key when interacting with focused menu items', () => {
    const menuContainer = document.createElement('div')
    menuContainer.setAttribute('role', 'menu')
    const menuItem = document.createElement('div')
    menuItem.setAttribute('role', 'menuitem')
    menuItem.tabIndex = -1
    menuContainer.append(menuItem)
    document.body.append(menuContainer)

    try {
      expect(shouldIgnorePlaybackHotkey(buildSpaceEvent(menuItem), menuItem)).toBe(true)
      expect(shouldIgnorePlaybackHotkey(buildSpaceEvent(document.body, true), document.body)).toBe(true)
    } finally {
      menuContainer.remove()
    }
  })
})
