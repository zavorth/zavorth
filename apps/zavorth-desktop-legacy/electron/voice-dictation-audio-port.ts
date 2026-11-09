/**
 * Voice dictation audio port — the desktop's view of the captured frames.
 *
 * The runtime owns the frames and decides when the capture is over; the
 * desktop owns the microphone and has to release it. The port is the seam
 * between them, and the one fact it adds is **the end of the capture**: the
 * core closes the port when the operator stops, when the silence ends the
 * dictation or when the capture fails, and that is the moment the machine
 * must stop recording — not the moment the transcription finishes.
 *
 * The port speaks the desktop's own shape on purpose: the Electron project
 * does not compile the repository runtime, so the contract it depends on is
 * declared here instead of imported.
 */

/** One captured frame, as the runtime describes it. */
export type VoiceDictationCapturedChunk = {
  bytes: Uint8Array;
  speechLikely: boolean;
  energy: number;
};

/** The frames the runtime captured. */
export type VoiceDictationAudioSource = {
  /** The media type of the frames the source delivers. */
  readonly contentType: string;
  start: () => Promise<void>;
  /** The next frame, or null when the source is exhausted. */
  nextChunk: () => Promise<VoiceDictationCapturedChunk | null>;
  stop: () => Promise<void>;
};

/** The port the dictation core consumes. */
export type VoiceDictationAudioPort = {
  readonly contentType: string;
  start: () => Promise<void>;
  nextChunk: () => Promise<VoiceDictationCapturedChunk | null>;
  stop: () => Promise<void>;
};

/**
 * Wraps the captured frames into the port the core consumes.
 *
 * The end of the capture is announced **once**: the core closes the port in
 * a `finally`, and a second close would tell the machine to release a
 * microphone that is already closed.
 */
export function createVoiceDictationAudioPort(
  source: VoiceDictationAudioSource,
  onCaptureEnded: () => void,
): VoiceDictationAudioPort {
  let ended = false;

  return {
    get contentType(): string {
      return source.contentType;
    },
    start: () => source.start(),
    nextChunk: () => source.nextChunk(),
    stop: async () => {
      await source.stop();
      if (ended) {
        return;
      }
      ended = true;
      onCaptureEnded();
    },
  };
}
