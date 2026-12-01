/**
 * Voice capture — the island's side of the microphone.
 *
 * The browser is the only place where a microphone can be opened, so the
 * island captures and the main process decides. What travels between them is
 * **raw PCM**: the runtime measures the level of every frame and the
 * transcription adapter owns the container the recognizer reads, so the
 * island never encodes an audio file.
 *
 * The tap is an AudioWorklet: it runs on the audio thread and hands the
 * samples over without touching the main thread. A deprecated
 * ScriptProcessor would do the same job with a worse guarantee.
 */

/** The sample rate the capture speaks. */
export const VOICE_CAPTURE_SAMPLE_RATE = 16_000;

/** The channel count the capture speaks. */
export const VOICE_CAPTURE_CHANNELS = 1;

/**
 * The worklet that taps the samples.
 *
 * It is loaded from a blob so the renderer ships one file less: the worklet
 * is three lines of code that belong to the tap, not to the build.
 */
const WORKLET_SOURCE = `
class ZavorthPcmTap extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel && channel.length) {
      this.port.postMessage(channel.slice(0));
    }
    return true;
  }
}
registerProcessor('zavorth-pcm-tap', ZavorthPcmTap);
`;

/**
 * Converts float samples into PCM16 little-endian mono.
 *
 * The conversion is the same one the runtime expects: the samples are
 * clamped to the full scale and written as signed 16-bit little-endian, so
 * the bytes that leave the renderer are the bytes the runtime measures.
 */
export function floatToPcm16(samples: Float32Array): Uint8Array {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);

  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index] ?? 0));
    view.setInt16(index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }

  return bytes;
}

export type VoiceCaptureOptions = {
  /** One captured frame of raw PCM. */
  onFrame: (bytes: Uint8Array) => void;
  /** The capture failed. */
  onError?: (error: Error) => void;
  /** Whether the operator allowed the microphone. */
  requestPermission?: () => Promise<boolean | undefined>;
};

export type VoiceCapture = {
  /** Opens the microphone and starts tapping. */
  start: () => Promise<void>;
  /** Closes the microphone and stops tapping. */
  stop: () => void;
  /** Whether the microphone is open. */
  readonly active: boolean;
};

/**
 * Opens the microphone and taps it into PCM frames.
 *
 * A microphone that cannot be opened is an honest failure: the error travels
 * to the caller instead of leaving a capture that delivers silence.
 */
export function createVoiceCapture(options: VoiceCaptureOptions): VoiceCapture {
  let stream: MediaStream | null = null;
  let context: AudioContext | null = null;
  let node: AudioWorkletNode | null = null;
  let sink: GainNode | null = null;

  const stop = (): void => {
    node?.port.close();
    node?.disconnect();
    node = null;

    sink?.disconnect();
    sink = null;

    stream?.getTracks().forEach((track) => track.stop());
    stream = null;

    if (context) {
      void context.close();
      context = null;
    }
  };

  const start = async (): Promise<void> => {
    if (stream) {
      return;
    }

    const permitted = await options.requestPermission?.();
    if (permitted === false) {
      throw new Error('The operator did not allow the microphone.');
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('This browser cannot open a microphone.');
    }

    const captured = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: VOICE_CAPTURE_CHANNELS,
        sampleRate: VOICE_CAPTURE_SAMPLE_RATE,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });

    try {
      const audioContext = new AudioContext({ sampleRate: VOICE_CAPTURE_SAMPLE_RATE });
      const source = audioContext.createMediaStreamSource(captured);

      const workletUrl = URL.createObjectURL(
        new Blob([WORKLET_SOURCE], { type: 'application/javascript' }),
      );
      try {
        await audioContext.audioWorklet.addModule(workletUrl);
      } finally {
        URL.revokeObjectURL(workletUrl);
      }

      const tap = new AudioWorkletNode(audioContext, 'zavorth-pcm-tap');
      tap.port.onmessage = (event: MessageEvent) => {
        const samples = event.data;
        if (samples instanceof Float32Array && samples.length > 0) {
          options.onFrame(floatToPcm16(samples));
        }
      };

      // The tap produces no output, so it needs a silent sink: a node that
      // is not connected to the destination is never pulled by the graph and
      // would never be called.
      const silence = audioContext.createGain();
      silence.gain.value = 0;

      source.connect(tap);
      tap.connect(silence);
      silence.connect(audioContext.destination);

      stream = captured;
      context = audioContext;
      node = tap;
      sink = silence;
    } catch (error: unknown) {
      captured.getTracks().forEach((track) => track.stop());
      throw error instanceof Error ? error : new Error(String(error));
    }
  };

  return {
    start,
    stop,
    get active(): boolean {
      return stream !== null;
    },
  };
}
