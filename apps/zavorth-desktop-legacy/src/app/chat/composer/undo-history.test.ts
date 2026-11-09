import { describe, expect, it } from 'vitest'

import { createComposerUndoHistory, isRedoShortcut, isUndoShortcut } from './undo-history'

const createKeyEvent = (overrides: Partial<KeyboardEvent> = {}) =>
  ({ altKey: false, ctrlKey: false, key: 'z', metaKey: false, shiftKey: false, ...overrides }) as KeyboardEvent

describe('Composer Undo and Redo Keyboard Shortcuts', () => {
  it('claims Cmd+Z and Ctrl+Z as undo, but not with Shift or Alt', () => {
    expect(isUndoShortcut(createKeyEvent({ metaKey: true }))).toBe(true)
    expect(isUndoShortcut(createKeyEvent({ ctrlKey: true }))).toBe(true)
    expect(isUndoShortcut(createKeyEvent({ metaKey: true, shiftKey: true }))).toBe(false)
    expect(isUndoShortcut(createKeyEvent({ altKey: true, metaKey: true }))).toBe(false)
    expect(isUndoShortcut(createKeyEvent({ key: 'a', metaKey: true }))).toBe(false)
    expect(isUndoShortcut(createKeyEvent())).toBe(false)
  })

  it('claims Cmd+Shift+Z everywhere and Ctrl+Y as redo', () => {
    expect(isRedoShortcut(createKeyEvent({ metaKey: true, shiftKey: true }))).toBe(true)
    expect(isRedoShortcut(createKeyEvent({ ctrlKey: true, shiftKey: true }))).toBe(true)
    expect(isRedoShortcut(createKeyEvent({ ctrlKey: true, key: 'y' }))).toBe(true)
    expect(isRedoShortcut(createKeyEvent({ metaKey: true }))).toBe(false)
    expect(isRedoShortcut(createKeyEvent({ altKey: true, ctrlKey: true, key: 'y' }))).toBe(false)
  })

  it('never treats one keystroke as both undo and redo', () => {
    const chords = [
      createKeyEvent({ metaKey: true }),
      createKeyEvent({ ctrlKey: true }),
      createKeyEvent({ metaKey: true, shiftKey: true }),
      createKeyEvent({ ctrlKey: true, shiftKey: true }),
      createKeyEvent({ ctrlKey: true, key: 'y' })
    ]

    for (const chord of chords) {
      expect(isUndoShortcut(chord) && isRedoShortcut(chord)).toBe(false)
    }
  })
})

describe('Composer Undo History Stack Management', () => {
  const createSnapshot = (text: string, caret = text.length) => ({ caret, text })

  it('steps back through discrete edits, newest first', () => {
    const history = createComposerUndoHistory()

    history.record(createSnapshot(''))
    history.record(createSnapshot('a'))
    history.record(createSnapshot('ab'))

    expect(history.undo(createSnapshot('abc'))?.text).toBe('ab')
    expect(history.undo(createSnapshot('ab'))?.text).toBe('a')
    expect(history.undo(createSnapshot('a'))?.text).toBe('')
    expect(history.undo(createSnapshot(''))).toBeNull()
  })

  it('redoes back to the state undo left, and stops at the newest', () => {
    const history = createComposerUndoHistory()

    history.record(createSnapshot('before'))

    const undoneState = history.undo(createSnapshot('before + pasted'))

    expect(undoneState?.text).toBe('before')
    expect(history.redo(createSnapshot('before'))?.text).toBe('before + pasted')
    expect(history.redo(createSnapshot('before + pasted'))).toBeNull()
  })

  it('restores the caret along with the text', () => {
    const history = createComposerUndoHistory()

    history.record({ caret: 3, text: 'hello world' })
    expect(history.undo({ caret: 0, text: 'changed' })).toEqual({ caret: 3, text: 'hello world' })
  })

  it('collapses a run of typing into one entry, so undo steps back by a burst', () => {
    let mockTime = 1_000
    const history = createComposerUndoHistory(200, () => mockTime)

    history.record(createSnapshot(''), { coalesce: true })
    mockTime += 50
    history.record(createSnapshot('h'), { coalesce: true })
    mockTime += 50
    history.record(createSnapshot('he'), { coalesce: true })

    expect(history.undo(createSnapshot('hel'))?.text).toBe('')
    expect(history.undo(createSnapshot(''))).toBeNull()
  })
})
