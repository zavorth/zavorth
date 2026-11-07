/**
 * Voice dictation silence policy — when the capture ends.
 *
 * The voice activity detector already says whether a chunk carries speech;
 * this policy says what to do with that answer over time. It is pure: the
 * caller feeds it observations and a clock, and it decides. Nothing here
 * touches a microphone, a timer or a transport.
 */

import type { VoiceDictationStopReason } from '../../../../contracts/voice/VoiceDictationContract.js';

export type VoiceDictationSilenceDecision = {
  shouldStop: boolean;
  reason: VoiceDictationStopReason | null;
  silenceMs: number;
};

export type VoiceDictationSilencePolicyOptions = {
  /** Silence that ends the dictation once speech was heard. */
  speechSilenceMs?: number;
  /** Silence that ends the dictation before any speech was heard. */
  initialSilenceMs?: number;
  /** Hard cap on the length of a dictation. */
  maxDurationMs?: number;
  now?: () => number;
};

const DEFAULT_SPEECH_SILENCE_MS = 1_200;
const DEFAULT_INITIAL_SILENCE_MS = 5_000;
const DEFAULT_MAX_DURATION_MS = 30_000;

export class VoiceDictationSilencePolicy {
  private readonly speechSilenceMs: number;
  private readonly initialSilenceMs: number;
  private readonly maxDurationMs: number;
  private readonly now: () => number;
  private readonly startedAt: number;
  private lastSpeechAt: number | null = null;
  private speechSeen = false;

  constructor(options: VoiceDictationSilencePolicyOptions = {}) {
    this.speechSilenceMs = Math.max(100, Number(options.speechSilenceMs ?? DEFAULT_SPEECH_SILENCE_MS));
    this.initialSilenceMs = Math.max(
      this.speechSilenceMs,
      Number(options.initialSilenceMs ?? DEFAULT_INITIAL_SILENCE_MS),
    );
    this.maxDurationMs = Math.max(1_000, Number(options.maxDurationMs ?? DEFAULT_MAX_DURATION_MS));
    this.now = options.now ?? (() => Date.now());
    this.startedAt = this.now();
  }

  /**
   * Feed one observed chunk. The policy answers whether the capture is over
   * and, when it is, why.
   */
  public observe(chunk: { speechLikely: boolean; energy?: number }): VoiceDictationSilenceDecision {
    const timestamp = this.now();

    if (chunk.speechLikely) {
      this.speechSeen = true;
      this.lastSpeechAt = timestamp;
    }

    if (timestamp - this.startedAt >= this.maxDurationMs) {
      return { shouldStop: true, reason: 'max-duration', silenceMs: this.elapsedSilence(timestamp) };
    }

    const silenceMs = this.elapsedSilence(timestamp);
    if (!this.speechSeen) {
      return silenceMs >= this.initialSilenceMs
        ? { shouldStop: true, reason: 'initial-silence', silenceMs }
        : { shouldStop: false, reason: null, silenceMs };
    }

    return silenceMs >= this.speechSilenceMs
      ? { shouldStop: true, reason: 'silence', silenceMs }
      : { shouldStop: false, reason: null, silenceMs };
  }

  private elapsedSilence(timestamp: number): number {
    if (this.lastSpeechAt === null) {
      return timestamp - this.startedAt;
    }
    return timestamp - this.lastSpeechAt;
  }
}
