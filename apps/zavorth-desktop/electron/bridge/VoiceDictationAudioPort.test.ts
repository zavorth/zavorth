import { describe, expect, it } from 'vitest';

import {
  createVoiceDictationAudioPort,
  type VoiceDictationAudioSource,
  type VoiceDictationCapturedChunk,
} from './VoiceDictationAudioPort.js';

function fakeSource(): { source: VoiceDictationAudioSource; stopped: number } {
  let stopped = 0;
  const chunk: VoiceDictationCapturedChunk = {
    bytes: new Uint8Array([1, 2, 3]),
    speechLikely: true,
    energy: 0.5,
  };

  return {
    get stopped(): number {
      return stopped;
    },
    source: {
      contentType: 'audio/l16;rate=16000;channels=1',
      start: async () => undefined,
      nextChunk: async () => chunk,
      stop: async () => {
        stopped += 1;
      },
    },
  };
}

describe('createVoiceDictationAudioPort', () => {
  it('speaks the media type of the source', () => {
    const fake = fakeSource();
    const port = createVoiceDictationAudioPort(fake.source, () => undefined);

    expect(port.contentType).toBe('audio/l16;rate=16000;channels=1');
  });

  it('announces the end of the capture once', async () => {
    const fake = fakeSource();
    let ended = 0;
    const port = createVoiceDictationAudioPort(fake.source, () => {
      ended += 1;
    });

    await port.stop();
    await port.stop();

    expect(ended).toBe(1);
    expect(fake.stopped).toBe(2);
  });

  it('delivers the frames of the source in order', async () => {
    const fake = fakeSource();
    const port = createVoiceDictationAudioPort(fake.source, () => undefined);

    const first = await port.nextChunk();
    const second = await port.nextChunk();

    expect(first?.energy).toBe(0.5);
    expect(second?.bytes).toEqual(new Uint8Array([1, 2, 3]));
  });
});
