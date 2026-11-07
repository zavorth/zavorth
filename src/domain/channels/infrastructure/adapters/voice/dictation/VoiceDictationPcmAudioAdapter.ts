/**
 * Voice dictation PCM audio adapter — the port of the dictation core bound to
 * the frames the host captures.
 *
 * The host owns the microphone; this adapter owns the frames. It accepts raw
 * PCM16 little-endian mono frames, measures how loud each one is, decides
 * whether the frame carries speech and hands the frames to the core in order.
 *
 * Two decisions live here on purpose:
 *
 * - **The level of a frame** is computed from the samples, not asked from the
 *   host. A detector implemented once is worth more than the same logic
 *   reimplemented per platform.
 * - **The noise floor adapts.** A fixed threshold is a lie on some microphones
 *   and unusable on others, so the floor follows the quietest recent frames
 *   and speech is what rises above it.
 *
 * The core never learns what a microphone is: it asks for the next chunk and
 * gets one, until the source says it is done.
 */

import type {
  VoiceDictationAudioChunk,
  VoiceDictationAudioPort,
} from '../../../../../../contracts/voice/VoiceDictationContract.js';
import {
  pcm16FrameEnergy,
  VOICE_DICTATION_PCM_CONTENT_TYPE,
  VOICE_DICTATION_PCM_FORMAT,
  type VoicePcmFormat,
} from './VoicePcmAudio.js';

export type VoiceDictationPcmAudioAdapterOptions = {
  /** The format the host captures in. */
  format?: VoicePcmFormat;
  /** The lowest energy that can ever count as speech. */
  absoluteSpeechFloor?: number;
  /** How many times the noise floor the energy must reach to count as speech. */
  speechRatio?: number;
  /** How many frames may wait for the core before the oldest ones are dropped. */
  maxQueuedFrames?: number;
  /** How long the source may stay quiet before the capture is treated as dead. */
  idleTimeoutMs?: number;
};

const DEFAULT_ABSOLUTE_SPEECH_FLOOR = 0.008;
const DEFAULT_SPEECH_RATIO = 3;
const DEFAULT_MAX_QUEUED_FRAMES = 512;
const DEFAULT_IDLE_TIMEOUT_MS = 10_000;

export class VoiceDictationPcmAudioAdapter implements VoiceDictationAudioPort {
  public readonly contentType: string = VOICE_DICTATION_PCM_CONTENT_TYPE;

  private readonly format: VoicePcmFormat;
  private readonly absoluteSpeechFloor: number;
  private readonly speechRatio: number;
  private readonly maxQueuedFrames: number;
  private readonly idleTimeoutMs: number;

  private queue: VoiceDictationAudioChunk[] = [];
  private accepting = false;
  private waiter: (() => void) | null = null;
  private noiseFloor: number | null = null;
  private droppedFrames = 0;

  constructor(options: VoiceDictationPcmAudioAdapterOptions = {}) {
    this.format = options.format ?? VOICE_DICTATION_PCM_FORMAT;
    this.absoluteSpeechFloor = Math.max(
      0,
      Number(options.absoluteSpeechFloor ?? DEFAULT_ABSOLUTE_SPEECH_FLOOR),
    );
    this.speechRatio = Math.max(1, Number(options.speechRatio ?? DEFAULT_SPEECH_RATIO));
    this.maxQueuedFrames = Math.max(1, Math.trunc(options.maxQueuedFrames ?? DEFAULT_MAX_QUEUED_FRAMES));
    this.idleTimeoutMs = Math.max(0, Math.trunc(options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS));
  }

  /** The format the host is expected to capture in. */
  public get formatOfCapture(): VoicePcmFormat {
    return this.format;
  }

  /** Frames dropped because the core was not asking for them fast enough. */
  public get dropped(): number {
    return this.droppedFrames;
  }

  /**
   * Opens the capture.
   *
   * Opening an already open capture keeps what it holds: the host opens the
   * capture before the core asks for it, and the frames that arrive in
   * between belong to this dictation — throwing them away would lose the
   * first words of what the operator said.
   */
  public async start(): Promise<void> {
    if (this.accepting) {
      this.wake();
      return;
    }

    this.queue = [];
    this.noiseFloor = null;
    this.droppedFrames = 0;
    this.accepting = true;
    this.wake();
  }

  /**
   * Accepts one captured frame.
   *
   * A frame that arrives while the capture is closed is dropped on purpose:
   * audio that lands after the operator released the key must not leak into
   * the next dictation.
   */
  public push(frame: Uint8Array): void {
    if (!this.accepting) {
      this.droppedFrames += 1;
      return;
    }

    const energy = pcm16FrameEnergy(frame);
    const speechLikely = this.looksLikeSpeech(energy);
    this.queue.push({ bytes: frame, speechLikely, energy });

    while (this.queue.length > this.maxQueuedFrames) {
      this.queue.shift();
      this.droppedFrames += 1;
    }

    this.wake();
  }

  /**
   * Announces that the source will not deliver more frames.
   *
   * The frames already captured are still delivered: the operator spoke, and
   * what they said is worth transcribing even if the microphone stopped a
   * moment later.
   */
  public close(): void {
    this.accepting = false;
    this.wake();
  }

  public async stop(): Promise<void> {
    this.accepting = false;
    this.wake();
  }

  public async nextChunk(): Promise<VoiceDictationAudioChunk | null> {
    for (;;) {
      const chunk = this.queue.shift();
      if (chunk) {
        return chunk;
      }
      if (!this.accepting) {
        return null;
      }
      const arrived = await this.waitForFrame();
      if (!arrived) {
        return null;
      }
    }
  }

  /**
   * Whether a level is speech rather than room noise.
   *
   * The floor follows the quiet frames, so a loud room does not make every
   * frame look like speech and a quiet room does not make speech invisible.
   */
  private looksLikeSpeech(energy: number): boolean {
    if (this.noiseFloor === null) {
      this.noiseFloor = energy;
      return energy >= this.absoluteSpeechFloor && energy > 0;
    }
    const speech = energy >= this.absoluteSpeechFloor && energy >= this.noiseFloor * this.speechRatio;
    if (!speech) {
      this.noiseFloor = this.noiseFloor * 0.9 + energy * 0.1;
    }
    return speech;
  }

  /** Waits for the next frame, or for the source to close. */
  private waitForFrame(): Promise<boolean> {
    if (this.idleTimeoutMs <= 0) {
      return new Promise((resolve) => {
        this.waiter = () => resolve(true);
      });
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (arrived: boolean): void => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        this.waiter = null;
        resolve(arrived);
      };
      const timer = setTimeout(() => finish(false), this.idleTimeoutMs);
      this.waiter = () => finish(true);
    });
  }

  private wake(): void {
    const waiter = this.waiter;
    this.waiter = null;
    waiter?.();
  }
}
