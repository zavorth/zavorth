import { describe, it, expect } from '@jest/globals';

import { VoiceDictationPcmAudioAdapter } from '../../../../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoiceDictationPcmAudioAdapter.js';

const pcmFrame = (samples: readonly number[]): Uint8Array => {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  samples.forEach((sample, index) => view.setInt16(index * 2, sample, true));
  return bytes;
};

const quiet = (): Uint8Array => pcmFrame([5, -5, 5, -5]);
const loud = (): Uint8Array => pcmFrame([9_000, -9_000, 9_000, -9_000]);

describe('VoiceDictationPcmAudioAdapter (the port bound to the captured frames)', () => {
  it('declares the format it really delivers', () => {
    const adapter = new VoiceDictationPcmAudioAdapter();

    expect(adapter.contentType).toBe('audio/l16;rate=16000;channels=1');
  });

  it('hands the captured frames to the core, in order', async () => {
    const adapter = new VoiceDictationPcmAudioAdapter();
    await adapter.start();

    adapter.push(quiet());
    adapter.push(loud());

    const first = await adapter.nextChunk();
    const second = await adapter.nextChunk();

    expect(first?.bytes).toEqual(quiet());
    expect(second?.bytes).toEqual(loud());
  });

  it('measures the level of every frame', async () => {
    const adapter = new VoiceDictationPcmAudioAdapter();
    await adapter.start();

    adapter.push(quiet());
    const chunk = await adapter.nextChunk();

    expect(chunk?.energy).toBeLessThan(0.01);
  });

  it('calls speech what rises above the noise of the room', async () => {
    const adapter = new VoiceDictationPcmAudioAdapter();
    await adapter.start();

    adapter.push(quiet());
    const silence = await adapter.nextChunk();

    adapter.push(loud());
    const voice = await adapter.nextChunk();

    expect(silence?.speechLikely).toBe(false);
    expect(voice?.speechLikely).toBe(true);
  });

  it('keeps delivering what was captured after the source closes', async () => {
    const adapter = new VoiceDictationPcmAudioAdapter();
    await adapter.start();

    adapter.push(loud());
    adapter.close();

    expect((await adapter.nextChunk())?.bytes).toEqual(loud());
    expect(await adapter.nextChunk()).toBeNull();
  });

  it('keeps the frames that arrived before the core asked for them', async () => {
    const adapter = new VoiceDictationPcmAudioAdapter();
    await adapter.start();

    // The host opens the capture before the core asks for it.
    adapter.push(loud());
    await adapter.start();

    expect((await adapter.nextChunk())?.bytes).toEqual(loud());
  });

  it('starts over when the capture was closed', async () => {
    const adapter = new VoiceDictationPcmAudioAdapter();
    await adapter.start();
    adapter.push(loud());
    adapter.close();

    await adapter.start();

    expect(await adapter.nextChunk()).toBeNull();
  });

  it('ends the capture when the source is exhausted', async () => {
    const adapter = new VoiceDictationPcmAudioAdapter();
    await adapter.start();
    adapter.close();

    expect(await adapter.nextChunk()).toBeNull();
  });

  it('does not leak frames that arrive after the capture closed', async () => {
    const adapter = new VoiceDictationPcmAudioAdapter();
    await adapter.start();
    adapter.close();

    adapter.push(loud());

    expect(await adapter.nextChunk()).toBeNull();
    expect(adapter.dropped).toBe(1);
  });

  it('drops the oldest frames when the core falls behind', async () => {
    const adapter = new VoiceDictationPcmAudioAdapter({ maxQueuedFrames: 2 });
    await adapter.start();

    adapter.push(pcmFrame([1]));
    adapter.push(pcmFrame([2]));
    adapter.push(pcmFrame([3]));

    expect(adapter.dropped).toBe(1);
    expect((await adapter.nextChunk())?.bytes).toEqual(pcmFrame([2]));
  });

  it('gives up on a microphone that stopped talking', async () => {
    const adapter = new VoiceDictationPcmAudioAdapter({ idleTimeoutMs: 20 });
    await adapter.start();

    expect(await adapter.nextChunk()).toBeNull();
  });
});
