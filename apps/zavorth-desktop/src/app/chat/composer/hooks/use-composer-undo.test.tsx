/**
 * Test suite: UseComposerUndo
 * Sovereign Zavorth Desktop Verification Contract
 */
import { render } from '@testing-library/react'
import { createRef, type RefObject } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { placeCaretAtEnd } from '../test-utils'

import { useComposerUndo } from './use-composer-undo'

function mountUndo(editorRef: RefObject<HTMLDivElement | null>, onSync: () => string) {
  const api: { current: ReturnType<typeof useComposerUndo> | null } = { current: null }

  const Harness = () => {
    api.current = useComposerUndo({ editorRef, syncDraftFromEditor: onSync })

    return null
  }

  const view = render(<Harness />)

  return { api, view }
}

function makeEditor(text: string) {
  const editor = document.createElement('div')
  editor.contentEditable = 'true'
  editor.tabIndex = 0
  editor.append(document.createTextNode(text))
  document.body.append(editor)

  const ref = createRef<HTMLDivElement>() as RefObject<HTMLDivElement | null>
  ref.current = editor

  return { editor, ref }
}

describe('useComposerUndo', () => {
  it('restores the pre-edit text, which is what a paste destroyed', () => {
    const { editor, ref } = makeEditor('before')
    placeCaretAtEnd(editor)

    const { api, view } = mountUndo(ref, () => editor.textContent || '')

    api.current!.recordUndoPoint()
    editor.append(document.createTextNode(' PASTED'))
    expect(editor.textContent).toBe('before PASTED')

    api.current!.undo()
    expect(editor.textContent).toBe('before')

    api.current!.redo()
    expect(editor.textContent).toBe('before PASTED')

    view.unmount()
    editor.remove()
  })

  it('withUndoPoint banks only when the edit actually ran', () => {
    const { editor, ref } = makeEditor('text')
    placeCaretAtEnd(editor)

    const { api, view } = mountUndo(ref, () => editor.textContent || '')

    expect(api.current!.withUndoPoint(() => false)).toBe(false)
    expect(api.current!.undo()).toBe(false)

    expect(
      api.current!.withUndoPoint(() => {
        editor.append(document.createTextNode('!'))

        return true
      })
    ).toBe(true)

    api.current!.undo()
    expect(editor.textContent).toBe('text')

    view.unmount()
    editor.remove()
  })

  it('claims a native historyUndo aimed at the focused editor', () => {
    const { editor, ref } = makeEditor('kept')
    editor.focus()
    placeCaretAtEnd(editor)

    const { api, view } = mountUndo(ref, () => editor.textContent || '')

    api.current!.recordUndoPoint()
    editor.append(document.createTextNode(' extra'))

    const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'historyUndo' })
    editor.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    expect(editor.textContent).toBe('kept')

    view.unmount()
    editor.remove()
  })

  it('disregards a historyUndo while another editor holds focus', () => {
    const { editor, ref } = makeEditor('mine')
    const { editor: other } = makeEditor('theirs')

    other.focus()

    const { api, view } = mountUndo(ref, () => editor.textContent || '')

    api.current!.recordUndoPoint()
    editor.append(document.createTextNode(' changed'))

    const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'historyUndo' })
    other.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
    expect(editor.textContent).toBe('mine changed')

    view.unmount()
    editor.remove()
    other.remove()
  })

  it('keeps two mounted composers independent', () => {
    const { editor: main, ref: mainRef } = makeEditor('main')
    const { editor: edit, ref: editRef } = makeEditor('edit')

    const mainUndo = mountUndo(mainRef, () => main.textContent || '')
    const editUndo = mountUndo(editRef, () => edit.textContent || '')

    mainUndo.api.current!.recordUndoPoint()
    main.append(document.createTextNode(' typed'))

    editUndo.api.current!.undo()
    expect(main.textContent).toBe('main typed')

    mainUndo.api.current!.undo()
    expect(main.textContent).toBe('main')
    expect(edit.textContent).toBe('edit')

    mainUndo.view.unmount()
    editUndo.view.unmount()
    main.remove()
    edit.remove()
  })

  it('reset discards history so undo cannot cross a draft swap', () => {
    const { editor, ref } = makeEditor('session A')
    placeCaretAtEnd(editor)

    const { api, view } = mountUndo(ref, () => editor.textContent || '')

    api.current!.recordUndoPoint()
    editor.append(document.createTextNode(' edited'))
    api.current!.resetUndoHistory()

    expect(api.current!.undo()).toBe(false)
    expect(editor.textContent).toBe('session A edited')

    view.unmount()
    editor.remove()
  })

  it('is inert when the editor ref is empty', () => {
    const ref = createRef<HTMLDivElement>() as RefObject<HTMLDivElement | null>
    const sync = vi.fn(() => '')

    const { api, view } = mountUndo(ref, sync)

    api.current!.recordUndoPoint()

    expect(api.current!.undo()).toBe(false)
    expect(sync).not.toHaveBeenCalled()

    view.unmount()
  })
})
