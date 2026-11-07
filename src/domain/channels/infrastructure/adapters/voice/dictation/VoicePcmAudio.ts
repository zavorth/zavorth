/**
 * Voice PCM audio — the wire format the host speaks and the container the
 * recognizer reads.
 *
 * The microphone produces raw PCM; the speech recognizers want a container.
 * `AudioTranscriptionService` compares the declared MIME type against the MIME
 * type it detects in the bytes and refuses the transcription when they
 * disagree, so the two ends of the ditation have to agree on one truth:
 *
 * - the audio port declares the format it really delivers (`audio/l16`);
 * - this module turns that format into the WAV every recognizer understands.
 *
 * No dependency, no codec: PCM16 little-endian mono is what every capture
 * pipeline already produces, and WAV is the container that carries it without
 * a codec.
 */

/** The sample rate the capture pipeline speaks. */
export const VOICE_DICTATION_PCM_SAMPLE_RATE = 16_000;

/** The channel count the capture pipeline speaks. */
export const VOICE_DICTATION_PCM_CHANNELS = 1;

/** The content type of raw PCM16 little-endian mono at the capture rate. */
export const VOICE_DICTATION_PCM_CONTENT_TYPE = 'audio/l16;rate=16000;channels=1' as const;

export type VoicePcmFormat = {
  readonly sampleRate: number;
  readonly channels: number;
};

export const VOICE_DICTATION_PCM_FORMAT: VoicePcmFormat = {
  sampleRate: VOICE_DICTATION_PCM_SAMPLE_RATE,
  channels: VOICE_DICTATION_PCM_CHANNELS,
};

/**
 * Whether a content type describes raw PCM16 — the format this module knows
 * how to containerize.
 */
export const isPcmContentType = (contentType: string): boolean =>
  /^audio\/l16\b/i.test(String(contentType || '').trim());

/**
 * The relative energy of a PCM16 frame, from 0 (silence) to 1 (full scale).
 *
 * The energy is the root mean square of the samples, normalized by the
 * amplitude of a full-scale sample. It is a level, not a voice detector: it
 * says how loud the frame was, and the silence policy of the domain decides
 * what that level means.
 */
export const pcm16FrameEnergy = (frame: Uint8Array): number => {
  const bytes = frame.byteLength - (frame.byteLength % 2);
  if (bytes <= 0) {
    return 0;
  }
  const view = new DataView(frame.buffer, frame.byteOffset, bytes);
  let sum = 0;
  for (let offset = 0; offset < bytes; offset += 2) {
    const sample = view.getInt16(offset, true) / 32_768;
    sum += sample * sample;
  }
  return Math.min(1, Math.sqrt(sum / (bytes / 2)));
};

/**
 * Wraps raw PCM16 in a WAV container.
 *
 * The header describes exactly the bytes that follow it, so the file the
 * recognizer receives is self-describing: sample rate, channels and depth
 * travel with the audio instead of being a promise made elsewhere.
 */
export const encodePcm16AsWav = (
  pcm: Uint8Array,
  format: VoicePcmFormat = VOICE_DICTATION_PCM_FORMAT,
): Uint8Array => {
  const sampleRate = Math.max(1, Math.trunc(format.sampleRate));
  const channels = Math.max(1, Math.trunc(format.channels));
  const dataBytes = pcm.byteLength - (pcm.byteLength % 2);
  const headerBytes = 44;
  const wav = new Uint8Array(headerBytes + dataBytes);
  const view = new DataView(wav.buffer);

  const writeAscii = (offset: number, text: string): void => {
    for (let index = 0; index < text.length; index += 1) {
      wav[offset + index] = text.charCodeAt(index);
    }
  };

  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);
  wav.set(pcm.subarray(0, dataBytes), headerBytes);

  return wav;
};
