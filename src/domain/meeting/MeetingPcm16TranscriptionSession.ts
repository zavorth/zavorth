import type {
  ISpeechTranscriptionAdapter,
} from '../channels/infrastructure/adapters/speech/stt/SpeechTranscriptionContract.js';
import type {
  MeetingTranscriptionProviderEvents,
  MeetingTranscriptionProviderSession,
} from './MeetingAgentParticipationContract.js';
import { wrapMeetingPcm16Wav } from './MeetingPcm16Audio.js';

const FRAME_DURATION_MS = 20;
const MAX_INPUT_CHUNK_BYTES = 512_000;
const MAX_PENDING_TRANSCRIPTION_BYTES = 11_520_000;

export interface MeetingPcm16TranscriptionOptions {
  readonly sampleRate: number;
  readonly vadThreshold: number;
  readonly preRollMs: number;
  readonly minSpeechDurationMs: number;
  readonly silenceDurationMs: number;
  readonly maxUtteranceDurationMs: number;
  readonly languageHint?: string;
  readonly modelId?: string;
  readonly prompt?: string;
}

export class MeetingPcm16TranscriptionSession implements MeetingTranscriptionProviderSession {
  private readonly abortController = new AbortController();
  private readonly frameBytes: number;
  private readonly preRollBytes: number;
  private readonly minSpeechBytes: number;
  private readonly silenceBytes: number;
  private readonly maxUtteranceBytes: number;
  private connected = true;
  private failed = false;
  private inputRemainder = Buffer.alloc(0);
  private preRoll = Buffer.alloc(0);
  private utteranceChunks: Buffer[] = [];
  private utteranceBytes = 0;
  private speechBytes = 0;
  private trailingSilenceBytes = 0;
  private pendingBytes = 0;
  private processing: Promise<void> = Promise.resolve();

  constructor(
    private readonly adapter: ISpeechTranscriptionAdapter,
    private readonly options: MeetingPcm16TranscriptionOptions,
    private readonly events: MeetingTranscriptionProviderEvents,
  ) {
    this.frameBytes = durationBytes(options.sampleRate, FRAME_DURATION_MS);
    this.preRollBytes = durationBytes(options.sampleRate, options.preRollMs);
    this.minSpeechBytes = durationBytes(options.sampleRate, options.minSpeechDurationMs);
    this.silenceBytes = durationBytes(options.sampleRate, options.silenceDurationMs);
    this.maxUtteranceBytes = durationBytes(options.sampleRate, options.maxUtteranceDurationMs);
  }

  isConnected(): boolean {
    return this.connected;
  }

  sendInput(audio: Buffer): void {
    if (!this.connected) return;
    try {
      if (!Buffer.isBuffer(audio) || audio.byteLength === 0 || audio.byteLength % 2 !== 0 ||
        audio.byteLength > MAX_INPUT_CHUNK_BYTES) {
        throw new Error('Meeting STT received an invalid or oversized PCM16 input chunk.');
      }
      this.inputRemainder = this.inputRemainder.byteLength
        ? Buffer.concat([this.inputRemainder, audio])
        : Buffer.from(audio);
      while (this.connected && this.inputRemainder.byteLength >= this.frameBytes) {
        const frame = this.inputRemainder.subarray(0, this.frameBytes);
        this.inputRemainder = this.inputRemainder.subarray(this.frameBytes);
        this.processFrame(frame);
      }
    } catch (error) {
      this.fail(error);
    }
  }

  async close(): Promise<void> {
    if (!this.connected && this.abortController.signal.aborted) {
      await this.processing;
      return;
    }
    this.connected = false;
    this.abortController.abort(new Error('Meeting STT session closed.'));
    this.resetBuffers();
    await this.processing;
  }

  private processFrame(frame: Buffer): void {
    const speech = pcm16FrameIsSpeech(frame, this.options.vadThreshold);
    if (!this.utteranceBytes && !speech) {
      this.rememberPreRoll(frame);
      return;
    }
    if (!this.utteranceBytes) {
      if (this.preRoll.byteLength) {
        this.utteranceChunks.push(this.preRoll);
        this.utteranceBytes = this.preRoll.byteLength;
        this.preRoll = Buffer.alloc(0);
      }
      this.events.onSpeechStart?.();
      if (!this.connected) return;
    }

    this.utteranceChunks.push(frame);
    this.utteranceBytes += frame.byteLength;
    if (speech) {
      this.speechBytes += frame.byteLength;
      this.trailingSilenceBytes = 0;
    } else {
      this.trailingSilenceBytes += frame.byteLength;
    }

    if (this.trailingSilenceBytes >= this.silenceBytes) {
      if (this.speechBytes >= this.minSpeechBytes) this.flushUtterance();
      else this.resetUtterance();
      return;
    }
    if (this.utteranceBytes >= this.maxUtteranceBytes) this.flushUtterance();
  }

  private rememberPreRoll(frame: Buffer): void {
    if (this.preRollBytes === 0) return;
    this.preRoll = this.preRoll.byteLength ? Buffer.concat([this.preRoll, frame]) : Buffer.from(frame);
    if (this.preRoll.byteLength > this.preRollBytes) {
      this.preRoll = this.preRoll.subarray(this.preRoll.byteLength - this.preRollBytes);
    }
  }

  private flushUtterance(): void {
    const audio = Buffer.concat(this.utteranceChunks, this.utteranceBytes);
    this.resetUtterance();
    if (!audio.byteLength || !this.connected) return;
    if (this.pendingBytes + audio.byteLength > MAX_PENDING_TRANSCRIPTION_BYTES) {
      throw new Error('Meeting STT backpressure limit exceeded while waiting for provider transcripts.');
    }
    this.pendingBytes += audio.byteLength;
    this.processing = this.processing.then(async () => {
      if (!this.connected) return;
      try {
        const output = await this.adapter.transcribe({
          audio: wrapMeetingPcm16Wav(audio, this.options.sampleRate),
          contentType: 'audio/wav',
          ...(this.options.languageHint ? { languageHint: this.options.languageHint } : {}),
          ...(this.options.modelId ? { modelId: this.options.modelId } : {}),
          ...(this.options.prompt ? { prompt: this.options.prompt } : {}),
          signal: this.abortController.signal,
        });
        const text = output.text.trim();
        if (text && this.connected && !this.abortController.signal.aborted) {
          this.events.onTranscript(text);
        }
      } catch (error) {
        if (!this.abortController.signal.aborted) this.fail(error);
      }
    }).finally(() => {
      this.pendingBytes = Math.max(0, this.pendingBytes - audio.byteLength);
    });
  }

  private resetUtterance(): void {
    this.utteranceChunks = [];
    this.utteranceBytes = 0;
    this.speechBytes = 0;
    this.trailingSilenceBytes = 0;
    this.preRoll = Buffer.alloc(0);
  }

  private resetBuffers(): void {
    this.inputRemainder = Buffer.alloc(0);
    this.resetUtterance();
    this.pendingBytes = 0;
  }

  private fail(error: unknown): void {
    if (this.failed) return;
    this.failed = true;
    this.connected = false;
    this.abortController.abort(error);
    this.resetBuffers();
    this.events.onError(error instanceof Error ? error : new Error(String(error)));
  }
}

function durationBytes(sampleRate: number, durationMs: number): number {
  return durationMs === 0 ? 0 : Math.max(2, Math.round(sampleRate * durationMs / 1_000) * 2);
}

function pcm16FrameIsSpeech(frame: Buffer, threshold: number): boolean {
  let squares = 0;
  for (let offset = 0; offset < frame.byteLength; offset += 2) {
    const sample = frame.readInt16LE(offset) / 32_768;
    squares += sample * sample;
  }
  return Math.sqrt(squares / (frame.byteLength / 2)) >= threshold;
}
