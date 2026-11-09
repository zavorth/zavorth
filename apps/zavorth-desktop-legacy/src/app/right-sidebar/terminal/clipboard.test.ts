import { afterEach, describe, expect, it } from 'vitest'
import { mirrorSelection, terminalClipboardIntent } from './clipboard'

afterEach(() => {
  window.getSelection()?.removeAllRanges()
  document.body.replaceChildren()
})

const createKeyboardEvent = (overrides: Partial<KeyboardEvent> & { key: string }) =>
  ({
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    type: 'keydown',
    ...overrides
  }) as KeyboardEvent

describe('terminalClipboardIntent evaluation', () => {
  it('does not intercept unselected Ctrl+C chords, preserving SIGINT across systems', () => {
    for (const isMac of [true, false]) {
      expect(
        terminalClipboardIntent(createKeyboardEvent({ ctrlKey: true, key: 'c' }), {
          hasSelection: false,
          isMac
        })
      ).toBeNull()
    }
  })

  it('triggers copy on Ctrl+C when text is highlighted on non-Mac platforms', () => {
    expect(
      terminalClipboardIntent(createKeyboardEvent({ ctrlKey: true, key: 'c' }), {
        hasSelection: true,
        isMac: false
      })
    ).toBe('copy')
  })

  it('reserves Ctrl+C for process control on Mac while using Cmd+C for copy', () => {
    expect(
      terminalClipboardIntent(createKeyboardEvent({ ctrlKey: true, key: 'c' }), {
        hasSelection: true,
        isMac: true
      })
    ).toBeNull()
    expect(
      terminalClipboardIntent(createKeyboardEvent({ key: 'c', metaKey: true }), {
        hasSelection: true,
        isMac: true
      })
    ).toBe('copy')
  })

  it('ignores copy chords when no active text selection is present', () => {
    expect(
      terminalClipboardIntent(createKeyboardEvent({ key: 'c', metaKey: true }), {
        hasSelection: false,
        isMac: true
      })
    ).toBeNull()
    expect(
      terminalClipboardIntent(
        createKeyboardEvent({ ctrlKey: true, key: 'c', shiftKey: true }),
        { hasSelection: false, isMac: false }
      )
    ).toBeNull()
  })

  it('resolves paste intentions independently of text selection states', () => {
    expect(
      terminalClipboardIntent(createKeyboardEvent({ key: 'v', metaKey: true }), {
        hasSelection: false,
        isMac: true
      })
    ).toBe('paste')
    expect(
      terminalClipboardIntent(
        createKeyboardEvent({ ctrlKey: true, key: 'v', shiftKey: true }),
        { hasSelection: false, isMac: false }
      )
    ).toBe('paste')
  })

  it('preserves underlying shell chords for unmatched key sequences', () => {
    expect(
      terminalClipboardIntent(createKeyboardEvent({ ctrlKey: true, key: 'v' }), {
        hasSelection: false,
        isMac: false
      })
    ).toBeNull()
    expect(
      terminalClipboardIntent(
        createKeyboardEvent({ altKey: true, ctrlKey: true, key: 'c' }),
        { hasSelection: true, isMac: false }
      )
    ).toBeNull()
    expect(
      terminalClipboardIntent(
        createKeyboardEvent({ key: 'c', metaKey: true, type: 'keyup' }),
        { hasSelection: true, isMac: true }
      )
    ).toBeNull()
  })
})

describe('mirrorSelection OS clipboard bridge', () => {
  const mountTestTerminalContainer = () => {
    const container = document.createElement('div')
    const textarea = document.createElement('textarea')
    textarea.className = 'xterm-helper-textarea'
    container.appendChild(textarea)
    document.body.appendChild(container)
    return { container, textarea }
  }

  it('populates helper textarea and establishes range when terminal holds focus', () => {
    const { container, textarea } = mountTestTerminalContainer()
    textarea.focus()
    mirrorSelection(container, 'npm run check')

    expect(textarea.value).toBe('npm run check')
    expect(textarea.selectionStart).toBe(0)
    expect(textarea.selectionEnd).toBe('npm run check'.length)
  })

  it('stages copied text without capturing document selection when focus resides elsewhere', () => {
    const { container, textarea } = mountTestTerminalContainer()
    const externalInput = document.createElement('textarea')
    document.body.appendChild(externalInput)
    externalInput.focus()

    mirrorSelection(container, 'persisted terminal text')

    expect(textarea.value).toBe('persisted terminal text')
    expect(textarea.selectionStart).toBe(textarea.selectionEnd)
    expect(document.activeElement).toBe(externalInput)
  })

  it('avoids interfering with active external document selections', () => {
    const { container, textarea } = mountTestTerminalContainer()
    textarea.focus()

    const externalNode = document.createElement('span')
    externalNode.textContent = 'external selection content'
    document.body.appendChild(externalNode)
    const domRange = document.createRange()
    domRange.selectNodeContents(externalNode)
    const activeSelection = window.getSelection()!
    activeSelection.removeAllRanges()
    activeSelection.addRange(domRange)

    mirrorSelection(container, 'buffered terminal data')

    expect(textarea.value).toBe('buffered terminal data')
    expect(textarea.selectionStart).toBe(textarea.selectionEnd)
    expect(activeSelection.toString()).toBe('external selection content')
  })

  it('clears mirrored buffer content when empty text is provided', () => {
    const { container, textarea } = mountTestTerminalContainer()
    textarea.focus()
    mirrorSelection(container, 'initial')
    mirrorSelection(container, '')

    expect(textarea.value).toBe('')
  })

  it('gracefully handles invocations prior to textarea DOM injection', () => {
    expect(() => mirrorSelection(document.createElement('div'), 'test')).not.toThrow()
  })
})
