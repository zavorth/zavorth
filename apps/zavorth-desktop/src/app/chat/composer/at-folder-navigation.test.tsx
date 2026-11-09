import type { Unstable_TriggerItem } from '@assistant-ui/core'
import { act, renderHook } from '@testing-library/react'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { useComposerTrigger } from './hooks/use-composer-trigger'
import { composerPlainText, renderComposerContents, RICH_INPUT_SLOT } from './rich-editor'

function createFolderItemFixture(folderPath: string): Unstable_TriggerItem {
  return {
    id: `@folder:${folderPath}|0`,
    type: 'folder',
    label: folderPath.split('/').filter(Boolean).pop() ?? folderPath,
    metadata: {
      icon: 'folder',
      display: folderPath,
      meta: 'dir',
      rawText: `@folder:${folderPath}`,
      insertId: folderPath
    }
  }
}

function setupEditorEnvironment(initialDraft: string) {
  const editorElement = document.createElement('div')
  editorElement.contentEditable = 'true'
  editorElement.dataset.slot = RICH_INPUT_SLOT
  document.body.append(editorElement)
  renderComposerContents(editorElement, initialDraft)

  const range = document.createRange()
  range.selectNodeContents(editorElement)
  range.collapse(false)
  const currentSelection = window.getSelection()
  currentSelection?.removeAllRanges()
  currentSelection?.addRange(range)

  const editorRef = createRef<HTMLDivElement>() as { current: HTMLDivElement | null }
  editorRef.current = editorElement

  const draftRef = { current: initialDraft }
  const setComposerTextSpy = vi.fn()

  const { result } = renderHook(() =>
    useComposerTrigger({
      at: { adapter: null, loading: false },
      draftRef,
      editorRef,
      requestMainFocus: vi.fn(),
      setComposerText: setComposerTextSpy,
      slash: { adapter: null, loading: false }
    })
  )

  act(() => {
    result.current.refreshTrigger()
  })

  return { editor: editorElement, result, setComposerText: setComposerTextSpy }
}

describe('Composer @ Folder Navigation and Autocomplete', () => {
  it('Tab on a folder walks into it and keeps the popover open', () => {
    const { editor, result } = setupEditorEnvironment('@app')

    expect(result.current.trigger).toMatchObject({ kind: '@', query: 'app' })

    act(() => {
      result.current.replaceTriggerWithChip(createFolderItemFixture('apps'), { descend: true })
    })

    expect(composerPlainText(editor)).toBe('@apps/')
    expect(editor.querySelector('[data-ref-text]')).toBeNull()
  })

  it('descends repeatedly, one level per Tab', () => {
    const { editor, result } = setupEditorEnvironment('@apps/desk')

    act(() => {
      result.current.replaceTriggerWithChip(createFolderItemFixture('apps/zavorth-desktop'), { descend: true })
    })

    expect(composerPlainText(editor)).toBe('@apps/zavorth-desktop/')
  })

  it('Enter on a folder commits it as a chip instead of descending', () => {
    const { editor, result } = setupEditorEnvironment('@app')

    act(() => {
      result.current.replaceTriggerWithChip(createFolderItemFixture('apps'))
    })

    const renderedChip = editor.querySelector('[data-ref-text]')
    expect(renderedChip).not.toBeNull()
    expect(renderedChip?.getAttribute('data-ref-kind')).toBe('folder')
    expect(composerPlainText(editor)).toContain('@folder:')
  })

  it('only descends for `@` folders — a file pick still commits', () => {
    const { editor, result } = setupEditorEnvironment('@main')

    const fileItem: Unstable_TriggerItem = {
      id: '@file:src/main.tsx|0',
      type: 'file',
      label: 'main.tsx',
      metadata: {
        icon: 'file',
        display: 'main.tsx',
        meta: 'src',
        rawText: '@file:src/main.tsx',
        insertId: 'src/main.tsx'
      }
    }

    act(() => {
      result.current.replaceTriggerWithChip(fileItem, { descend: true })
    })

    expect(editor.querySelector('[data-ref-kind="file"]')).not.toBeNull()
  })

  it('Backspace climbs out one segment at a time', () => {
    const { editor, result } = setupEditorEnvironment('@apps/zavorth-desktop/')

    let isHandled = false
    act(() => {
      isHandled = result.current.ascendTriggerPath()
    })

    expect(isHandled).toBe(true)
    expect(composerPlainText(editor)).toBe('@apps/')
  })

  it('Backspace drops a partially typed segment before its parent', () => {
    const { editor, result } = setupEditorEnvironment('@apps/desk')

    act(() => {
      result.current.ascendTriggerPath()
    })

    expect(composerPlainText(editor)).toBe('@apps/')
  })

  it('leaves Backspace alone when there is no path to climb', () => {
    const { result } = setupEditorEnvironment('@apps')

    let isHandled = true
    act(() => {
      isHandled = result.current.ascendTriggerPath()
    })

    expect(isHandled).toBe(false)
  })

  it('preserves text typed before the mention', () => {
    const { editor, result } = setupEditorEnvironment('look at @app')

    act(() => {
      result.current.replaceTriggerWithChip(createFolderItemFixture('apps'), { descend: true })
    })

    expect(composerPlainText(editor)).toBe('look at @apps/')
  })
})
