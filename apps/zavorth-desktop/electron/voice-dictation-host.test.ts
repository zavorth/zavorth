import { describe, expect, it, vi } from 'vitest'

import {
  createVoiceDictationHost,
  type VoiceDictationComposer,
  type VoiceDictationOutcome,
  type VoiceDictationPhaseEvent,
  type VoiceDictationSession,
} from './voice-dictation-host'

type FakeSession = {
  session: VoiceDictationSession
  frames: Uint8Array[]
  ended: number
  resolve: (outcome: VoiceDictationOutcome) => void
  reject: (error: unknown) => void
}

function fakeComposer() {
  let onPhase: (event: VoiceDictationPhaseEvent) => void = () => undefined
  const sessions: FakeSession[] = []

  const composer: VoiceDictationComposer = (composerOptions) => {
    onPhase = composerOptions.onPhase
    const frames: Uint8Array[] = []
    let ended = 0
    let resolve!: (outcome: VoiceDictationOutcome) => void
    let reject!: (error: unknown) => void
    const done = new Promise<VoiceDictationOutcome>((res, rej) => {
      resolve = res
      reject = rej
    })

    const session: VoiceDictationSession = {
      pushFrame: (bytes) => frames.push(bytes),
      endCapture: () => {
        ended += 1
      },
      run: () => done,
    }

    sessions.push({
      session,
      frames,
      get ended() {
        return ended
      },
      resolve,
      reject,
    })
    return session
  }

  return {
    composer,
    sessions,
    emit: (event: VoiceDictationPhaseEvent) => onPhase(event),
  }
}

/** Lets every pending microtask of the host settle. */
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('createVoiceDictationHost', () => {
  it('opens a session and feeds it the captured frames', () => {
    const { composer, sessions } = fakeComposer()
    const host = createVoiceDictationHost({ compose: composer })

    expect(host.start()).toBe(true)
    expect(host.listening).toBe(true)

    host.pushFrame(new Uint8Array([1, 2, 3]))

    expect(sessions).toHaveLength(1)
    expect(sessions[0]?.frames).toHaveLength(1)
    expect(sessions[0]?.frames[0]).toEqual(new Uint8Array([1, 2, 3]))
  })

  it('does not open a second session while one is open', () => {
    const { composer, sessions } = fakeComposer()
    const host = createVoiceDictationHost({ compose: composer })

    host.start()

    expect(host.start()).toBe(false)
    expect(sessions).toHaveLength(1)
  })

  it('alternates the capture when it is toggled', () => {
    const { composer, sessions } = fakeComposer()
    const host = createVoiceDictationHost({ compose: composer })

    expect(host.toggle()).toBe(true)
    expect(host.toggle()).toBe(false)
    expect(sessions[0]?.ended).toBe(1)
  })

  it('publishes the phases of the dictation', () => {
    const { composer, emit } = fakeComposer()
    const events: VoiceDictationPhaseEvent[] = []
    const host = createVoiceDictationHost({
      compose: composer,
      onEvent: (event) => events.push(event),
    })

    host.start()
    emit({ phase: 'listening' })
    emit({ phase: 'waveform', energy: 0.4 })

    expect(events).toEqual([
      { phase: 'listening' },
      { phase: 'waveform', energy: 0.4 },
    ])
  })

  it('publishes the outcome when the dictation ends', async () => {
    const { composer, sessions } = fakeComposer()
    const events: VoiceDictationPhaseEvent[] = []
    const host = createVoiceDictationHost({
      compose: composer,
      onEvent: (event) => events.push(event),
    })

    host.start()
    sessions[0]?.resolve({
      status: 'completed',
      transcript: 'olá mundo',
      error: null,
      pendingConsentScopes: [],
    })
    await flush()

    expect(events).toEqual([
      {
        phase: 'result',
        status: 'completed',
        transcript: 'olá mundo',
        error: null,
        pendingConsentScopes: [],
      },
    ])
    expect(host.listening).toBe(false)
  })

  it('names the capabilities the operator still owes when the consent refuses', async () => {
    const { composer, sessions } = fakeComposer()
    const events: VoiceDictationPhaseEvent[] = []
    const host = createVoiceDictationHost({
      compose: composer,
      onEvent: (event) => events.push(event),
    })

    host.start()
    sessions[0]?.resolve({
      status: 'consent-denied',
      transcript: 'olá mundo',
      error: 'a required scope was never granted',
      pendingConsentScopes: ['voice-paste-external'],
    })
    await flush()

    expect(events).toEqual([
      {
        phase: 'result',
        status: 'consent-denied',
        transcript: 'olá mundo',
        error: 'a required scope was never granted',
        pendingConsentScopes: ['voice-paste-external'],
      },
    ])
  })

  it('publishes the end of the capture and stops listening to the machine', () => {
    const { composer, emit } = fakeComposer()
    const events: VoiceDictationPhaseEvent[] = []
    const host = createVoiceDictationHost({
      compose: composer,
      onEvent: (event) => events.push(event),
    })

    host.start()
    emit({ phase: 'listening' })
    emit({ phase: 'capture-ended' })

    expect(events).toEqual([
      { phase: 'listening' },
      { phase: 'capture-ended' },
    ])
    // The microphone is closed and the recognizer is working: the host is no
    // longer listening, but the session is still open until the result.
    expect(host.status).toBe('transcribing')
    expect(host.listening).toBe(true)
  })

  it('keeps the dictation alive when the surface refuses to draw', () => {
    const { composer } = fakeComposer()
    const log = vi.fn()
    const host = createVoiceDictationHost({
      compose: composer,
      onEvent: () => {
        throw new Error('the island window is gone')
      },
      log,
    })

    expect(() => host.start()).not.toThrow()
    expect(host.listening).toBe(true)
  })

  it('reports honestly when the dictation cannot even start', () => {
    const events: VoiceDictationPhaseEvent[] = []
    const host = createVoiceDictationHost({
      compose: () => {
        throw new Error('the runtime is not reachable')
      },
      onEvent: (event) => events.push(event),
    })

    expect(host.start()).toBe(false)
    expect(events).toEqual([
      {
        phase: 'result',
        status: 'failed',
        transcript: null,
        error: 'the runtime is not reachable',
        pendingConsentScopes: [],
      },
    ])
  })

  it('drops the frames that arrive after the dictation ended', async () => {
    const { composer, sessions } = fakeComposer()
    const host = createVoiceDictationHost({ compose: composer })

    host.start()
    host.pushFrame(new Uint8Array([1]))
    sessions[0]?.resolve({
      status: 'completed',
      transcript: 'olá mundo',
      error: null,
      pendingConsentScopes: [],
    })
    await flush()

    host.pushFrame(new Uint8Array([2]))

    expect(sessions[0]?.frames).toHaveLength(1)
  })
})
