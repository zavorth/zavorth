import { describe, it, expect } from '@jest/globals';

import {
  encodePcm16AsWav,
  isPcmContentType,
  pcm16FrameEnergy,
  VOICE_DICTATION_PCM_CONTENT_TYPE,
} from '../../../../../../../src/domain/channels/infrastructure/adapters/voice/dictation/VoicePcmAudio.js';

const pcmFrame = (samples: readonly number[]): Uint8Array => {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  samples.forEach((sample, index) => view.setInt16(index * 2, sample, true));
  return bytes;
};

describe('VoicePcmAudio (the wire format and the container)', () => {
  it('recognizes the content type the host really delivers', () => {
    expect(isPcmContentType(VOICE_DICTATION_PCM_CONTENT_TYPE)).toBe(true);
    expect(isPcmContentType('audio/l16;rate=16000;channels=1')).toBe(true);
    expect(isPcmContentType('audio/wav')).toBe(false);
    expect(isPcmContentType('')).toBe(false);
  });

  it('measures the level of a frame', () => {
    expect(pcm16FrameEnergy(pcmFrame([0, 0, 0, 0]))).toBe(0);
    expect(pcm16FrameEnergy(pcmFrame([32_767, -32_768]))).toBeGreaterThan(0.99);
    expect(pcm16FrameEnergy(pcmFrame([32_767, -32_768]))).toBeLessThanOrEqual(1);
    expect(pcm16FrameEnergy(new Uint8Array(0))).toBe(0);
  });

  it('measures a quiet frame as quiet and a loud frame as loud', () => {
    const quiet = pcm16FrameEnergy(pcmFrame([10, -10, 10, -10]));
    const loud = pcm16FrameEnergy(pcmFrame([8_000, -8_000, 8_000, -8_000]));

    expect(quiet).toBeLessThan(0.01);
    expect(loud).toBeGreaterThan(0.2);
  });

  it('wraps the samples in a WAV container that describes them', () => {
    const pcm = pcmFrame([1_000, -1_000, 2_000, -2_000]);
    const wav = encodePcm16AsWav(pcm, { sampleRate: 16_000, channels: 1 });
    const view = new DataView(wav.buffer);

    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wav.subarray(8, 12))).toBe('WAVE');
    expect(String.fromCharCode(...wav.subarray(12, 16))).toBe('fmt ');
    expect(String.fromCharCode(...wav.subarray(36, 40))).toBe('data');
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint32(28, true)).toBe(32_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(pcm.length);
    expect(wav.length).toBe(44 + pcm.length);
  });

  it('keeps the samples untouched inside the container', () => {
    const pcm = pcmFrame([123, -456, 789, -1_011]);
    const wav = encodePcm16AsWav(pcm);

    expect(Array.from(wav.subarray(44))).toEqual(Array.from(pcm));
  });
});
