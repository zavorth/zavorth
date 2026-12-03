import { describe, expect, it } from '@jest/globals';
import {
  readMeetingPcm16Wav,
  wrapMeetingPcm16Wav,
} from '../../../src/domain/meeting/MeetingPcm16Audio.js';

const pcm = Buffer.from([1, 0, 255, 127, 0, 128, 254, 255]);

describe('MeetingPcm16Audio', () => {
  it('round-trips mono PCM16 through a canonical RIFF/WAVE container', () => {
    const wav = wrapMeetingPcm16Wav(pcm, 24_000);

    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.readUInt32LE(4)).toBe(wav.byteLength - 8);
    expect(wav.readUInt16LE(20)).toBe(1);
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(readMeetingPcm16Wav(wav)).toEqual({ audio: pcm, sampleRate: 24_000 });
  });

  it('accepts unrelated WAV chunks and their required padding', () => {
    const original = wrapMeetingPcm16Wav(pcm, 16_000);
    const list = Buffer.alloc(12);
    list.write('LIST', 0, 4, 'ascii');
    list.writeUInt32LE(3, 4);
    list.write('abc', 8, 3, 'ascii');
    const data = original.subarray(36);
    const wav = Buffer.concat([original.subarray(0, 36), list, data]);
    wav.writeUInt32LE(wav.byteLength - 8, 4);

    expect(readMeetingPcm16Wav(wav)).toEqual({ audio: pcm, sampleRate: 16_000 });
  });

  it('rejects truncated RIFF payloads', () => {
    const wav = wrapMeetingPcm16Wav(pcm, 24_000);
    wav.writeUInt32LE(wav.byteLength, 4);

    expect(() => readMeetingPcm16Wav(wav)).toThrow('truncated RIFF/WAVE');
  });

  it('rejects stereo, non-PCM, and empty audio instead of resampling silently', () => {
    const stereo = wrapMeetingPcm16Wav(pcm, 24_000, 2);
    const ieeeFloat = wrapMeetingPcm16Wav(pcm, 24_000);
    ieeeFloat.writeUInt16LE(3, 20);
    const empty = wrapMeetingPcm16Wav(pcm, 24_000);
    empty.writeUInt32LE(0, 40);
    empty.writeUInt32LE(36, 4);

    expect(() => readMeetingPcm16Wav(stereo)).toThrow('mono PCM16 WAV');
    expect(() => readMeetingPcm16Wav(ieeeFloat)).toThrow('mono PCM16 WAV');
    expect(() => readMeetingPcm16Wav(empty.subarray(0, 44))).toThrow('empty, odd-byte, or oversized');
  });

  it('validates PCM boundaries before allocating a WAV header', () => {
    expect(() => wrapMeetingPcm16Wav(Buffer.alloc(0), 24_000)).toThrow('non-empty');
    expect(() => wrapMeetingPcm16Wav(Buffer.alloc(3), 24_000)).toThrow('even-byte');
    expect(() => wrapMeetingPcm16Wav(pcm, 7_999)).toThrow('invalid sample rate');
    expect(() => readMeetingPcm16Wav(Buffer.from('not a wav payload'))).toThrow('valid RIFF/WAVE');
  });
});
