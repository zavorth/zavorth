import { describe, expect, it } from 'vitest'

import {
  addAnnotatePin,
  type AnnotatePinDraft,
  beginAnnotateMode,
  clearAnnotatePins,
  clearAnnotateStack,
  emptyAnnotateSession,
  emptyAnnotateStack,
  endAnnotateMode,
  removeAnnotatePin,
  updateAnnotatePinNote
} from './stack'

const TEST_PNG_DATA = 'data:image/png;base64,AAAA'

function createDraft(note: string, kind: 'area' | 'element' = 'element'): AnnotatePinDraft {
  return {
    imageDataUrl: TEST_PNG_DATA,
    kind,
    note,
    pageTitle: 'Demo Test Page',
    pageUrl: 'http://localhost:5174/',
    rect: { height: 24, width: 80, x: 10, y: 12 },
    identity:
      kind === 'element'
        ? {
            css: { 'font-size': '14px' },
            html: '<button class="go">Go</button>',
            selector: 'button.go',
            tag: 'button',
            text: 'Go'
          }
        : undefined
  }
}

describe('PreviewAnnotate Stack Model', () => {
  it('sequentially increments pin indices across elements and areas', () => {
    let stack = emptyAnnotateStack()
    stack = addAnnotatePin(stack, createDraft('Fix layout overflow'))
    stack = addAnnotatePin(stack, createDraft('Align element rect', 'area'))

    expect(stack.pins.map(pin => pin.number)).toEqual([1, 2])
    expect(stack.pins[0]?.kind).toBe('element')
    expect(stack.pins[1]?.kind).toBe('area')
    expect(stack.nextNumber).toBe(3)
  })

  it('preserves established pin numbers when an item is removed', () => {
    let stack = emptyAnnotateStack()
    stack = addAnnotatePin(stack, createDraft('Initial item'))
    stack = addAnnotatePin(stack, createDraft('Second item'))
    stack = addAnnotatePin(stack, createDraft('Third item'))

    stack = removeAnnotatePin(stack, stack.pins[1]!.id)
    stack = addAnnotatePin(stack, createDraft('Fourth item'))

    expect(stack.pins.map(pin => pin.number)).toEqual([1, 3, 4])
  })

  it('updates pin note text immutably', () => {
    let stack = emptyAnnotateStack()
    stack = addAnnotatePin(stack, createDraft(''))
    stack = updateAnnotatePinNote(stack, stack.pins[0]!.id, 'Update label formatting')

    expect(stack.pins[0]?.note).toBe('Update label formatting')
  })

  it('resets entire state and number counters on stack clear', () => {
    let stack = addAnnotatePin(emptyAnnotateStack(), createDraft('Temporary item'))
    stack = clearAnnotateStack(stack)
    stack = addAnnotatePin(stack, createDraft('Fresh item'))

    expect(stack.pins[0]?.number).toBe(1)
  })

  it('preserves incremental numbering counter when clearing completed pins', () => {
    let stack = emptyAnnotateStack()
    stack = addAnnotatePin(stack, createDraft('Step 1'))
    stack = addAnnotatePin(stack, createDraft('Step 2'))
    stack = clearAnnotatePins(stack)
    stack = addAnnotatePin(stack, createDraft('Step 3'))

    expect(stack.pins.map(pin => pin.number)).toEqual([3])
  })
})

describe('PreviewAnnotate Session Lifecycle', () => {
  it('tears down active overlay state on mode exit', () => {
    let session = beginAnnotateMode(emptyAnnotateSession())
    session = {
      ...session,
      draft: createDraft('Inflight draft'),
      stack: addAnnotatePin(session.stack, createDraft('Saved pin'))
    }
    session = endAnnotateMode(session)

    expect(session.mode).toBe(false)
    expect(session.overlayLive).toBe(false)
    expect(session.draft).toBeNull()
    expect(session.stack.pins).toHaveLength(1)
  })
})
