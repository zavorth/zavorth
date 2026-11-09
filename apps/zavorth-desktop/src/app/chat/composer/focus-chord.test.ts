import { afterEach, describe, expect, it } from 'vitest'
import { $workspaceIsPage } from '@/app/routes'
import { closeSwitcher } from '@/store/session-switcher'
import { onComposerFocusRequest } from './focus'
import { handleComposerFocusChord } from './focus-chord'

function createSyntheticChordEvent(initializer: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ctrlKey: true,
    key: 'l',
    ...initializer
  })
}

const flushDeferredTaskQueue = () => new Promise<void>(resolve => setTimeout(resolve, 1))

async function captureFocusRequests(event: KeyboardEvent): Promise<string[]> {
  const capturedTargets: string[] = []
  const unsubscribe = onComposerFocusRequest(({ target }) => capturedTargets.push(target))

  handleComposerFocusChord(event)
  await flushDeferredTaskQueue()
  unsubscribe()

  return capturedTargets
}

describe('ComposerFocusChordDispatcher', () => {
  afterEach(() => {
    $workspaceIsPage.set(false)
    closeSwitcher()
    document.body.replaceChildren()
  })

  it('routes focus to active main composer upon chord detection and halts event propagation', async () => {
    const chord = createSyntheticChordEvent()
    const targets = await captureFocusRequests(chord)

    expect(targets).toEqual(['main'])
    expect(chord.defaultPrevented).toBe(true)
  })

  it('disregards non-matching modifier sequences and shifted variants', async () => {
    expect(await captureFocusRequests(createSyntheticChordEvent({ ctrlKey: false }))).toEqual([])
    expect(await captureFocusRequests(createSyntheticChordEvent({ shiftKey: true }))).toEqual([])
  })

  it('aborts when the keyboard event was previously consumed by an upstream listener', async () => {
    const chord = createSyntheticChordEvent()
    chord.preventDefault()

    expect(await captureFocusRequests(chord)).toEqual([])
  })

  it('defers chord to active terminal without text selection for screen clearing', async () => {
    const terminalContainer = document.createElement('div')
    terminalContainer.setAttribute('data-terminal', '')
    const terminalInput = document.createElement('textarea')
    terminalContainer.append(terminalInput)
    document.body.append(terminalContainer)
    terminalInput.focus()

    const chord = createSyntheticChordEvent()
    expect(await captureFocusRequests(chord)).toEqual([])
    expect(chord.defaultPrevented).toBe(false)
  })

  it('yields when blocking modal surfaces or full-page views are active', async () => {
    const modalDialog = document.createElement('div')
    modalDialog.setAttribute('role', 'dialog')
    document.body.append(modalDialog)
    expect(await captureFocusRequests(createSyntheticChordEvent())).toEqual([])

    document.body.replaceChildren()
    $workspaceIsPage.set(true)
    expect(await captureFocusRequests(createSyntheticChordEvent())).toEqual([])
  })
})
