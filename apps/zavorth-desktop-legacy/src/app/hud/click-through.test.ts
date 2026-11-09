import { beforeEach, describe, expect, it } from 'vitest'
import { hudIgnoresMouse } from './click-through'

function mountHudFixture() {
  document.body.innerHTML = ''

  const mountNode = document.createElement('div')
  mountNode.id = 'root'

  const shellNode = document.createElement('div')
  shellNode.setAttribute('data-hud-shell', '')

  const composerBar = document.createElement('input')
  composerBar.setAttribute('data-slot', 'composer-rich-input')

  const modalOverlay = document.createElement('div')
  modalOverlay.setAttribute('role', 'dialog')

  shellNode.append(composerBar)
  mountNode.append(shellNode)
  document.body.append(mountNode, modalOverlay)

  return { composerBar, mountNode, modalOverlay, shellNode }
}

describe('hudIgnoresMouse hit-testing policy', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('permits click-through over external transparent background frames', () => {
    const { mountNode, shellNode } = mountHudFixture()

    for (const surroundingNode of [mountNode, document.body, document.documentElement, shellNode]) {
      expect(hudIgnoresMouse(shellNode, surroundingNode, null, true)).toBe(true)
    }
  })

  it('blocks click-through over interactive input controls and portaled modal dialogs', () => {
    const { composerBar, modalOverlay, shellNode } = mountHudFixture()

    expect(hudIgnoresMouse(shellNode, composerBar, null, true)).toBe(false)
    expect(hudIgnoresMouse(shellNode, modalOverlay, null, true)).toBe(false)
  })

  it('captures pointer input while active composer holds focus', () => {
    const { composerBar, mountNode, shellNode } = mountHudFixture()
    expect(hudIgnoresMouse(shellNode, mountNode, composerBar, true)).toBe(false)
  })

  it('maintains solid hit area while focus resides within rich editor content', () => {
    const { composerBar, mountNode, shellNode } = mountHudFixture()
    const contentEditableSpan = document.createElement('span')
    contentEditableSpan.contentEditable = 'true'
    composerBar.append(contentEditableSpan)

    expect(hudIgnoresMouse(shellNode, mountNode, contentEditableSpan, true)).toBe(false)
  })

  it('preserves pointer capture when portaled dialog holds active focus', () => {
    const { mountNode, modalOverlay, shellNode } = mountHudFixture()
    expect(hudIgnoresMouse(shellNode, mountNode, modalOverlay, true)).toBe(false)
  })

  it('releases click-through restriction when parent window loses activation', () => {
    const { mountNode, modalOverlay, shellNode } = mountHudFixture()
    expect(hudIgnoresMouse(shellNode, mountNode, modalOverlay, false)).toBe(true)
  })

  it('treats unfocused document body as absent focus', () => {
    const { mountNode, shellNode } = mountHudFixture()
    expect(hudIgnoresMouse(shellNode, mountNode, document.body, true)).toBe(true)
  })

  it('maintains pointer capture during active dragging gestures even if coordinates leave target', () => {
    const { mountNode, shellNode } = mountHudFixture()
    const dragAffordance = document.createElement('div')
    dragAffordance.setAttribute('data-hud-grabbing', '')
    shellNode.append(dragAffordance)

    expect(hudIgnoresMouse(shellNode, mountNode, null, true)).toBe(false)
    expect(hudIgnoresMouse(shellNode, null, null, true)).toBe(false)
  })
})
