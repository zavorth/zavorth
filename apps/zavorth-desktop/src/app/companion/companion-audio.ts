/**
 * Audio helpers for the Companion recorder.
 *
 * These live outside the React component so the encoder can be exercised on
 * its own: the recorder captures WebM/Opus, and the WAV re-encode is the part
 * that decides whether a multimodal provider accepts the attachment at all.
 */

export function audioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? 'audio/webm';
}

/**
 * Converts a recorded clip to 16-bit PCM WAV.
 *
 * Chromium's MediaRecorder produces WebM/Opus, but several multimodal
 * providers (Gemini's OpenAI-compatible endpoint among them) accept only WAV
 * or MP3 for inline audio. The renderer already has Web Audio, so the clip is
 * decoded and re-encoded locally instead of sending a format the model will
 * reject. If decoding is unavailable, the original blob is returned and the
 * provider's real rejection remains visible.
 */
export async function toWavBlob(blob: Blob): Promise<Blob> {
  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { readonly webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!AudioCtx) return blob;

  const context = new AudioCtx();
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    const channels = decoded.numberOfChannels;
    const frameCount = decoded.length;
    if (frameCount === 0 || channels === 0) return blob;

    const mono = new Float32Array(frameCount);
    for (let channel = 0; channel < channels; channel += 1) {
      const data = decoded.getChannelData(channel);
      for (let index = 0; index < frameCount; index += 1) {
        mono[index] += data[index] / channels;
      }
    }

    const bytesPerSample = 2;
    const dataSize = frameCount * bytesPerSample;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);
    const writeAscii = (offset: number, text: string): void => {
      for (let index = 0; index < text.length; index += 1) {
        view.setUint8(offset + index, text.charCodeAt(index));
      }
    };

    writeAscii(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, decoded.sampleRate, true);
    view.setUint32(28, decoded.sampleRate * bytesPerSample, true);
    view.setUint16(32, bytesPerSample, true);
    view.setUint16(34, 16, true);
    writeAscii(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let index = 0; index < frameCount; index += 1) {
      const sample = Math.max(-1, Math.min(1, mono[index]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += bytesPerSample;
    }

    return new Blob([buffer], { type: 'audio/wav' });
  } finally {
    void context.close();
  }
}
