import { describe, expect, it, vi } from 'vitest'

import {
  createVoiceDictationAudioPort,
  type VoiceDictationAudioSource,
  type VoiceDictationCapturedChunk,
} from './voice-dictation-audio-port'

type FakeSource = {
  source: VoiceDictationAudioSource
  stopped: number
}

function fakeSource(): FakeSource {
  let stopped = 0
  const chunk: VoiceDictationCapturedChunk = {
    bytes: new Uint8Array([1, 2, 3]),
    speechLikely: true,
    energy: 0.5,
  }

  return {
    source: {
      contentType: 'audio/l16;rate=16000;channels=1',
      start: async () => undefined,
      nextChunk: async () => chunk,
      stop: async () => {
        stopped += 1
      },
    },
    get stopped() {
      return stopped
    },
  }
}

describe('createVoiceDictationAudioPort', () => {
  it('announces the end of the capture when the core closes the port', async () => {
    const { source } = fakeSource()
    const onCaptureEnded = vi.fn()
    const port = createVoiceDictationAudioPort(source, onCaptureEnded)

    await port.stop()

    expect(onCaptureEnded).toHaveBeenCalledTimes(1)
  })

  it('announces the end of the capture only once', async () => {
    const { source } = fakeSource()
    const onCaptureEnded = vi.fn()
    const port = createVoiceDictationAudioPort(source, onCaptureEnded)

    await port.stop()
    await port.stop()

    expect(onCaptureEnded).toHaveBeenCalledTimes(1)
  })

  it('still closes the source when the end of the capture was already announced', async () => {
    const fake = fakeSource()
    const port = createVoiceDictationAudioPort(fake.source, () => undefined)

    await port.stop()
    await port.stop()

    expect(fake.stopped).toBe(2)
  })

  it('keeps the media type of the source', () => {
    const { source } = fakeSource()
    const port = createVoiceDictationAudioPort(source, () => undefined)

    expect(port.contentType).toBe('audio/l16;rate=16000;channels=1')
  })

  it('delivers the frames the source captured', async () => {
    const { source } = fakeSource()
    const port = createVoiceDictationAudioPort(source, () => undefined)

    const chunk = await port.nextChunk()

    expect(chunk?.bytes).toEqual(new Uint8Array([1, 2, 3]))
    expect(chunk?.speechLikely).toBe(true)
    expect(chunk?.energy).toBe(0.5)
  })
})
