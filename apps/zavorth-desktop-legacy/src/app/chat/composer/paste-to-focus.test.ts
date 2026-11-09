import { afterEach, describe, expect, it, vi } from 'vitest'

import { onComposerAttachImagesRequest, onComposerFocusRequest, onComposerInsertRequest } from './focus'
import { ComposerClipboardFocusRouter, handleWindowPaste, routeClipboardToComposer } from './paste-to-focus'

function createMockClipboard({ files = [] as File[], text = '' } = {}): DataTransfer {
  return {
    files: { item: (idx: number) => files[idx] ?? null, length: files.length },
    getData: (format: string) => (format === 'text' || format === 'text/plain' ? text : ''),
    items: files.map(file => ({ getAsFile: () => file, kind: 'file', type: file.type }))
  } as unknown as DataTransfer
}

const createSampleImageFile = (filename = 'capture.png') =>
  new File([new Uint8Array(8192)], filename, { type: 'image/png' })

const flushEventBusMacroTask = () => new Promise(resolve => setTimeout(resolve, 1))

function createSyntheticPasteEvent(clipboardData: DataTransfer, eventTarget: EventTarget = document.body): ClipboardEvent {
  const pasteEvt = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
  Object.defineProperty(pasteEvt, 'clipboardData', { value: clipboardData })
  Object.defineProperty(pasteEvt, 'target', { value: eventTarget })
  return pasteEvt
}

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('ComposerClipboardFocusRouter: routeClipboardToComposer', () => {
  it('dispatches incoming text to active composer via insert request', async () => {
    const textAccumulator: string[] = []
    const unsubscribe = onComposerInsertRequest(({ text }) => textAccumulator.push(text))

    expect(routeClipboardToComposer(createMockClipboard({ text: 'greetings' }))).toBe(true)
    await flushEventBusMacroTask()
    unsubscribe()

    expect(textAccumulator).toEqual(['greetings'])
  })

  it('promotes raw hyperlinks into formatted @url directives on insertion', async () => {
    const textAccumulator: string[] = []
    const unsubscribe = onComposerInsertRequest(({ text }) => textAccumulator.push(text))

    routeClipboardToComposer(createMockClipboard({ text: 'visit https://zavorth.internal/docs' }))
    await flushEventBusMacroTask()
    unsubscribe()

    expect(textAccumulator[0]).toContain('@url:')
  })

  it('attaches image files and pulls focus when clipboard is solely graphical', async () => {
    const blobAccumulator: Blob[][] = []
    const focusNotificationFlags: boolean[] = []
    const unsubscribeAttach = onComposerAttachImagesRequest(({ blobs }) => blobAccumulator.push(blobs))
    const unsubscribeFocus = onComposerFocusRequest(() => focusNotificationFlags.push(true))

    expect(routeClipboardToComposer(createMockClipboard({ files: [createSampleImageFile()] }))).toBe(true)
    await flushEventBusMacroTask()
    unsubscribeAttach()
    unsubscribeFocus()

    expect(blobAccumulator).toHaveLength(1)
    expect(blobAccumulator[0]).toHaveLength(1)
    expect(focusNotificationFlags).toHaveLength(1)
  })

  it('handles compound payloads with both image attachments and textual notes', async () => {
    const blobAccumulator: Blob[][] = []
    const textAccumulator: string[] = []
    const unsubscribeAttach = onComposerAttachImagesRequest(({ blobs }) => blobAccumulator.push(blobs))
    const unsubscribeInsert = onComposerInsertRequest(({ text }) => textAccumulator.push(text))

    routeClipboardToComposer(
      createMockClipboard({ files: [createSampleImageFile()], text: 'composite payload text' })
    )
    await flushEventBusMacroTask()
    unsubscribeAttach()
    unsubscribeInsert()

    expect(blobAccumulator).toHaveLength(1)
    expect(textAccumulator).toEqual(['composite payload text'])
  })

  it('declines handling when data transfer payload contains no usable elements', () => {
    expect(routeClipboardToComposer(createMockClipboard())).toBe(false)
  })
})

describe('ComposerClipboardFocusRouter: handleWindowPaste', () => {
  it('intercepts and swallows paste events dispatched on non-editable body elements', () => {
    const pasteEvt = createSyntheticPasteEvent(createMockClipboard({ text: 'sample' }))
    handleWindowPaste(pasteEvt)
    expect(pasteEvt.defaultPrevented).toBe(true)
  })

  it('defers to native handlers when paste targets editable input controls', () => {
    const nativeInputElement = document.createElement('input')
    document.body.append(nativeInputElement)
    const pasteEvt = createSyntheticPasteEvent(createMockClipboard({ text: 'sample' }), nativeInputElement)

    handleWindowPaste(pasteEvt)
    expect(pasteEvt.defaultPrevented).toBe(false)
  })

  it('defers execution when overlay dialogs are currently displayed', () => {
    const modalDialogElement = document.createElement('div')
    modalDialogElement.setAttribute('role', 'dialog')
    document.body.append(modalDialogElement)
    const pasteEvt = createSyntheticPasteEvent(createMockClipboard({ text: 'sample' }))

    handleWindowPaste(pasteEvt)
    expect(pasteEvt.defaultPrevented).toBe(false)
  })

  it('retains default state on previously cancelled or empty paste interactions', () => {
    const preCancelledEvt = createSyntheticPasteEvent(createMockClipboard({ text: 'sample' }))
    preCancelledEvt.preventDefault()

    handleWindowPaste(preCancelledEvt)
    expect(preCancelledEvt.defaultPrevented).toBe(true)

    const emptyEvt = createSyntheticPasteEvent(createMockClipboard())
    handleWindowPaste(emptyEvt)
    expect(emptyEvt.defaultPrevented).toBe(false)
  })
})
