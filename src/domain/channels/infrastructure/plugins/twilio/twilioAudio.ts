/**
 * Twilio wire audio — G.711 μ-law ⇄ linear PCM16 and WAV extraction.
 *
 * Twilio Media Streams carry 8 kHz mono G.711 μ-law; the voice engine speaks
 * linear PCM16 (and wants a WAV container for STT providers). This module is
 * the thin table-math adapter: the standard ITU G.711 companding algorithm,
 * a structural RIFF walker for provider TTS WAV payloads, and the 20 ms frame
 * chunking the media stream protocol expects. Pure functions only — every
 * byte in, every byte out, no hidden state.
 */

/** Twilio media streams run at 8 kHz, 20 ms frames of 1 byte per sample. */
export const TWILIO_PCM_SAMPLE_RATE = 8000;

/** One 20 ms media frame: 160 μ-law samples at 8 kHz. */
export const TWILIO_MEDIA_FRAME_BYTES = 160;

/** Segment boundaries for the 14-bit μ-law magnitude (classic g711 table). */
const MULAW_SEGMENTS = [0x3f, 0x7f, 0xff, 0x1ff, 0x3ff, 0x7ff, 0xfff, 0x1fff] as const;

/** G.711 bias: the decoder adds it back, so the encoder must add it first. */
const MULAW_BIAS = 0x84;

/** G.711 input ceiling; anything louder saturates at the codec maximum. */
const MULAW_CLIP = 32635;

/**
 * Encode one linear PCM16 sample as a G.711 μ-law byte (the classic
 * g711.c algorithm: bias, clip, 14-bit magnitude, segment lookup, all bits
 * inverted).
 */
export function mulawEncodeSample(pcm16: number): number {
  const clipped = Math.max(-MULAW_CLIP, Math.min(MULAW_CLIP, Math.trunc(pcm16)));
  const negative = clipped < 0;
  // 16-bit → 14-bit magnitude domain. The bias belongs before the shift and
  // is what makes encode/decode symmetric: without it every segment boundary
  // is off by up to half a quantization step (a 124-count error at a sample
  // of 1000, audible as a constant DC offset on the wire).
  const magnitude = (Math.abs(clipped) + MULAW_BIAS) >> 2;
  const mask = negative ? 0x7f : 0xff;
  let segment = 0;
  while (segment < 8 && magnitude > MULAW_SEGMENTS[segment]) {
    segment += 1;
  }
  if (segment >= 8) {
    // Out of range (|sample| >> 2 beyond the μ-law ceiling): saturate.
    return 0x7f ^ mask;
  }
  const quantized = (segment << 4) | ((magnitude >> (segment + 1)) & 0x0f);
  return quantized ^ mask;
}

/** Decode one G.711 μ-law byte to a linear PCM16 sample (classic g711.c). */
export function mulawDecodeSample(mulaw: number): number {
  const complement = (~mulaw) & 0xff;
  const biased = ((complement & 0x0f) << 3) + 0x84;
  const shifted = biased << ((complement & 0x70) >> 4);
  return (complement & 0x80) !== 0 ? 0x84 - shifted : shifted - 0x84;
}

/** μ-law payload (1 byte per sample) → PCM16 little-endian buffer. */
export function mulawDecodeBuffer(payload: Buffer): Buffer {
  const pcm = Buffer.alloc(payload.length * 2);
  for (let i = 0; i < payload.length; i += 1) {
    pcm.writeInt16LE(mulawDecodeSample(payload[i]), i * 2);
  }
  return pcm;
}

/** PCM16 little-endian buffer → μ-law payload (1 byte per sample). */
export function mulawEncodeBuffer(pcm16Le: Buffer): Buffer {
  const sampleCount = Math.floor(pcm16Le.length / 2);
  const payload = Buffer.alloc(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    payload[i] = mulawEncodeSample(pcm16Le.readInt16LE(i * 2));
  }
  return payload;
}

/** PCM16 samples (Int16Array) → μ-law payload. */
export function mulawEncodeSamples(samples: Int16Array): Buffer {
  const payload = Buffer.alloc(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    payload[i] = mulawEncodeSample(samples[i]);
  }
  return payload;
}

/** True when every PCM16 little-endian sample in the buffer is exactly zero. */
export function isSilentPcm16(pcm16Le: Buffer): boolean {
  for (let i = 0; i + 1 < pcm16Le.length; i += 2) {
    if (pcm16Le[i] !== 0 || pcm16Le[i + 1] !== 0) {
      return false;
    }
  }
  return true;
}

/**
 * Split a μ-law payload into media frames of TWILIO_MEDIA_FRAME_BYTES
 * (20 ms each). The final frame may be shorter; Twilio accepts short frames.
 */
export function chunkMulawFrames(payload: Buffer): Buffer[] {
  const frames: Buffer[] = [];
  for (let offset = 0; offset < payload.length; offset += TWILIO_MEDIA_FRAME_BYTES) {
    frames.push(payload.subarray(offset, offset + TWILIO_MEDIA_FRAME_BYTES));
  }
  return frames;
}

/** Structurally parsed WAV fmt chunk (what the honest extraction accepts). */
interface WavFormat {
  audioFormat: number;
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
}

function readWavFormatAndData(wav: Buffer): { format: WavFormat; data: Buffer } | null {
  if (wav.length < 12) return null;
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }
  let offset = 12;
  let format: WavFormat | null = null;
  let data: Buffer | null = null;
  while (offset + 8 <= wav.length) {
    const chunkId = wav.toString('ascii', offset, offset + 4);
    const chunkSize = wav.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    const bodyEnd = Math.min(bodyStart + chunkSize, wav.length);
    if (chunkId === 'fmt ' && !format) {
      if (bodyEnd - bodyStart < 16) return null;
      format = {
        audioFormat: wav.readUInt16LE(bodyStart),
        channels: wav.readUInt16LE(bodyStart + 2),
        sampleRate: wav.readUInt32LE(bodyStart + 4),
        bitsPerSample: wav.readUInt16LE(bodyStart + 14),
      };
    } else if (chunkId === 'data' && !data) {
      data = wav.subarray(bodyStart, bodyEnd);
    }
    // RIFF chunks are word-aligned: odd sizes carry one padding byte.
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }
  if (!format || !data) return null;
  return { format, data };
}

/**
 * Extract mono 8 kHz PCM16 samples from a WAV buffer: structural RIFF walk,
 * honest boundaries — only uncompressed 16-bit PCM converts (anything else
 * returns null so the caller reports a precise failure instead of guessing).
 * Stereo is downmixed by averaging; other rates are linearly resampled.
 */
export function extractPcm16Mono8kFromWav(wav: Buffer): Int16Array | null {
  const parsed = readWavFormatAndData(wav);
  if (!parsed) return null;
  const { format, data } = parsed;
  if (format.audioFormat !== 1 || format.bitsPerSample !== 16) {
    // Not linear PCM16 (e.g. float or ADPCM): refuse rather than corrupt.
    return null;
  }
  const channels = Math.max(1, format.channels);
  const sampleCount = Math.floor(data.length / 2 / channels);

  const mono = new Int16Array(sampleCount);
  for (let frame = 0; frame < sampleCount; frame += 1) {
    let sum = 0;
    for (let channel = 0; channel < channels; channel += 1) {
      sum += data.readInt16LE((frame * channels + channel) * 2);
    }
    mono[frame] = Math.round(sum / channels);
  }

  if (format.sampleRate === TWILIO_PCM_SAMPLE_RATE) {
    return mono;
  }
  if (format.sampleRate <= 0) {
    return null;
  }
  return resampleLinear(mono, format.sampleRate, TWILIO_PCM_SAMPLE_RATE);
}

/** Linear interpolation resampler (mono PCM16). */
export function resampleLinear(samples: Int16Array, fromRate: number, toRate: number): Int16Array {
  if (fromRate === toRate || samples.length === 0) {
    return samples;
  }
  const outputLength = Math.max(1, Math.floor((samples.length * toRate) / fromRate));
  const output = new Int16Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    const sourcePos = (i * fromRate) / toRate;
    const left = Math.floor(sourcePos);
    const right = Math.min(samples.length - 1, left + 1);
    const fraction = sourcePos - left;
    output[i] = Math.round(samples[left] * (1 - fraction) + samples[right] * fraction);
  }
  return output;
}
