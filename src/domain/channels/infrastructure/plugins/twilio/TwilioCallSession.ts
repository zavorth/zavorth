/**
 * TwilioCallSession — one governed phone call, end to end.
 *
 * A Twilio Media Stream is a transport on top of the shared duplex voice
 * engine: inbound μ-law frames are decoded to PCM16, windowed, and fed to
 * VoiceMediaStreamDuplexService (the engine's VAD, STT, utterance assembly,
 * and turn coordination). Every assembled utterance is routed through the
 * channel's approval spine (the gateway's routeCallUtterance → the shared
 * onMessageReceived path), and the spoken reply is delivered by the
 * delivery law (sendMessage → speakReply): TTS WAV → mono 8 kHz PCM16 →
 * μ-law frames → media stream.
 *
 * Grace window: when the stream or call drops, the duplex session stays
 * alive for a configurable window (TWILIO_GRACE_PERIOD_MS, default 30 s).
 * A reconnecting stream for the same callSid re-adopts the SAME duplex
 * session mid-call; only after the window expires does the call finalize.
 */

import type { VoiceRealtimeDuplexSessionService } from '../../../voice/VoiceRealtimeDuplexSession.js';
import type { VoiceMediaStreamDuplexService } from '../../../voice/VoiceMediaStreamDuplex.js';
import type { VoiceTtsSynthResult } from '../../../voice/VoiceTtsSynthesizeService.js';
import { pcmInt16ToWav } from '../../../voice/VoicePcmWav.js';
import {
  chunkMulawFrames,
  extractPcm16Mono8kFromWav,
  isSilentPcm16,
  mulawDecodeBuffer,
  mulawEncodeBuffer,
  TWILIO_PCM_SAMPLE_RATE,
} from './twilioAudio.js';
import {
  encodeTwilioClearFrame,
  encodeTwilioMarkFrame,
  encodeTwilioMediaFrame,
} from './twilioMediaStreamProtocol.js';

/** One 20 ms media frame of 8 kHz μ-law. */
export const TWILIO_MEDIA_WINDOW_SAMPLES = 4000; // 500 ms of 8 kHz PCM16

/** Transport port for the media stream WebSocket (adapters must not throw). */
export interface TwilioMediaStreamSocket {
  /** Enqueue one text frame; never throws (the adapter isolates socket errors). */
  send(data: string): void;
  /** Close the underlying socket. */
  close(code?: number, reason?: string): void;
}

/** Injectable clock so the grace window is deterministic under test. */
export interface TwilioCallClock {
  now(): number;
  schedule(delayMs: number, callback: () => void): { cancel(): void };
}

/** Production clock: wall time + setTimeout. */
export const realTwilioCallClock: TwilioCallClock = {
  now: () => Date.now(),
  schedule: (delayMs, callback) => {
    const timer = setTimeout(callback, delayMs);
    timer.unref?.();
    return { cancel: () => clearTimeout(timer) };
  },
};

/** Text-to-speech port over the voice engine's synthesize result. */
export interface TwilioTtsPort {
  synthesize(input: { text: string; surface?: string }): Promise<VoiceTtsSynthResult>;
}

/** The approval spine this channel routes every utterance through. */
export interface TwilioCallSpine {
  routeCallUtterance(input: { callSid: string; from: string; to: string; text: string }): Promise<boolean>;
}

export type TwilioCallPhase = 'pending' | 'active' | 'grace' | 'finalized';

export interface TwilioCallSnapshot {
  callSid: string;
  from: string;
  to: string;
  phase: TwilioCallPhase;
  streamSid: string | null;
  duplexSessionId: string | null;
  connected: boolean;
  windowsIngested: number;
  silenceWindowsIngested: number;
  lastReplyText: string | null;
  lastDeliveryReason: string | null;
  lastMarkAck: string | null;
}

export type TwilioSpeakResult =
  | { ok: true; framesSent: number; mark: string }
  | { ok: false; reason: string };

export class TwilioCallSession {
  public readonly callSid: string;
  public readonly from: string;
  public readonly to: string;

  private readonly spine: TwilioCallSpine;
  private readonly duplex: VoiceRealtimeDuplexSessionService;
  private readonly media: VoiceMediaStreamDuplexService;
  private readonly tts: TwilioTtsPort;
  private readonly clock: TwilioCallClock;
  private readonly gracePeriodMs: number;
  private readonly mediaWindowSamples: number;
  private readonly onFinalize: ((session: TwilioCallSession) => void) | null;

  private phase: TwilioCallPhase = 'pending';
  private streamSid: string | null = null;
  private socket: TwilioMediaStreamSocket | null = null;
  public duplexSessionId: string | null = null;
  private pendingPcmChunks: Buffer[] = [];
  private pendingPcmSamples = 0;
  private graceTimer: { cancel(): void } | null = null;
  private windowsIngested = 0;
  private silenceWindowsIngested = 0;
  private lastReplyText: string | null = null;
  private lastDeliveryReason: string | null = null;
  private lastMarkAck: string | null = null;
  private markCounter = 0;

  constructor(options: {
    callSid: string;
    from: string;
    to: string;
    spine: TwilioCallSpine;
    duplex: VoiceRealtimeDuplexSessionService;
    media: VoiceMediaStreamDuplexService;
    tts: TwilioTtsPort;
    clock: TwilioCallClock;
    gracePeriodMs: number;
    mediaWindowSamples?: number;
    onFinalize?: (session: TwilioCallSession) => void;
  }) {
    this.callSid = options.callSid;
    this.from = options.from;
    this.to = options.to;
    this.spine = options.spine;
    this.duplex = options.duplex;
    this.media = options.media;
    this.tts = options.tts;
    this.clock = options.clock;
    this.gracePeriodMs = Math.max(0, Math.floor(options.gracePeriodMs));
    this.mediaWindowSamples = Math.max(160, Math.floor(options.mediaWindowSamples ?? TWILIO_MEDIA_WINDOW_SAMPLES));
    this.onFinalize = options.onFinalize ?? null;
  }

  public get currentPhase(): TwilioCallPhase {
    return this.phase;
  }

  /**
   * Attach a media stream: start the duplex voice session on first connect,
   * or re-adopt the surviving session when the stream reconnects inside the
   * grace window. Fails honestly when the engine refuses (e.g. session cap).
   */
  public startOrAdoptStream(streamSid: string, socket: TwilioMediaStreamSocket): { ok: boolean; reason?: string } {
    if (this.phase === 'finalized') {
      return { ok: false, reason: 'call session already finalized' };
    }
    if (!this.duplexSessionId) {
      let started: ReturnType<VoiceRealtimeDuplexSessionService['start']>;
      try {
        started = this.duplex.start({
          surface: 'twilio',
          // The governed turn: every recognized utterance flows through the
          // shared spine (allowlist → approval spine → broker → audit).
          // The spoken reply arrives through the spine's reply callback →
          // the channel delivery law (sendMessage → speakReply), so the
          // session turn itself returns an empty text and never double-speaks.
          agentHandler: async ({ agentText }) => {
            await this.spine.routeCallUtterance({
              callSid: this.callSid,
              from: this.from,
              to: this.to,
              text: agentText,
            });
            return { replyText: '' };
          },
          ownerUserId: this.from || null,
        });
      } catch (error: unknown) {
        this.lastDeliveryReason = error instanceof Error ? error.message : String(error);
        return { ok: false, reason: this.lastDeliveryReason };
      }
      this.duplexSessionId = started.sessionId;
    }
    if (this.graceTimer) {
      this.graceTimer.cancel();
      this.graceTimer = null;
    }
    this.streamSid = streamSid;
    this.socket = socket;
    this.phase = 'active';
    return { ok: true };
  }

  /**
   * Ingest one inbound media payload (base64 μ-law). Frames accumulate into
   * 500 ms windows; a speech window goes to the engine wrapped as an 8 kHz
   * WAV, a fully silent window goes as an empty silence tick so the engine's
   * utterance assembler polls (its own end-of-speech detection).
   */
  public async ingestInboundMedia(payloadBase64: string): Promise<void> {
    const pcm = mulawDecodeBuffer(Buffer.from(payloadBase64, 'base64'));
    this.pendingPcmChunks.push(pcm);
    this.pendingPcmSamples += Math.floor(pcm.length / 2);
    while (this.pendingPcmSamples >= this.mediaWindowSamples) {
      const window = this.takeWindow(this.mediaWindowSamples);
      const silent = isSilentPcm16(window);
      if (silent) {
        this.silenceWindowsIngested += 1;
        await this.ingestWindow('', false);
      } else {
        const samples = new Int16Array(
          window.buffer,
          window.byteOffset,
          Math.floor(window.length / 2),
        );
        const wav = pcmInt16ToWav(samples, { sampleRate: TWILIO_PCM_SAMPLE_RATE });
        await this.ingestWindow(wav.toString('base64'), false);
      }
    }
  }

  /**
   * The stream dropped (Twilio `stop` or socket close). Detach the socket,
   * flush any trailing audio as a forced end-of-utterance so the caller's
   * last words still reach governance, then open the grace window. A
   * reconnect inside the window re-adopts the same duplex session; after
   * the window the call finalizes.
   */
  public async streamDropped(): Promise<void> {
    if (this.phase === 'grace' || this.phase === 'finalized') {
      return;
    }
    this.socket = null;
    this.streamSid = null;
    // A trailing utterance must still be governed even though the line is
    // dead: force-flush what the engine has buffered.
    await this.flushPendingAudio(true);
    if (this.phase === 'pending' || this.gracePeriodMs <= 0) {
      this.finalize();
      return;
    }
    this.phase = 'grace';
    this.graceTimer = this.clock.schedule(this.gracePeriodMs, () => {
      this.graceTimer = null;
      this.finalize();
    });
  }

  /** Finalize the call: end the duplex session and deregister the record. */
  public finalize(): void {
    if (this.graceTimer) {
      this.graceTimer.cancel();
      this.graceTimer = null;
    }
    if (this.phase === 'finalized') {
      return;
    }
    this.phase = 'finalized';
    this.socket = null;
    this.streamSid = null;
    this.pendingPcmChunks = [];
    this.pendingPcmSamples = 0;
    if (this.duplexSessionId) {
      // The engine's end() is a no-op for unknown/already-ended sessions.
      this.duplex.end(this.duplexSessionId);
    }
    this.onFinalize?.(this);
  }

  /**
   * Speak one reply on the call: synthesize text through the voice engine's
   * TTS, extract mono 8 kHz PCM16 from the WAV payload, encode μ-law frames,
   * stream them, and leave a mark so playback position is observable.
   */
  public async speakReply(text: string): Promise<TwilioSpeakResult> {
    const spoken = String(text ?? '').trim();
    if (!spoken) {
      this.lastDeliveryReason = 'nothing to speak';
      return { ok: false, reason: this.lastDeliveryReason };
    }
    if (this.phase !== 'active' || !this.socket || !this.streamSid) {
      this.lastDeliveryReason = 'call stream is not connected';
      return { ok: false, reason: this.lastDeliveryReason };
    }
    this.lastReplyText = spoken;
    const synthesis = await this.tts.synthesize({ text: spoken, surface: 'twilio' });
    if (!synthesis.ok) {
      this.lastDeliveryReason = `TTS failed (${synthesis.code}): ${synthesis.message}`;
      return { ok: false, reason: this.lastDeliveryReason };
    }
    if (synthesis.mimeType !== 'audio/wav') {
      this.lastDeliveryReason =
        `TTS provider returned ${synthesis.mimeType}; the Twilio media stream requires WAV PCM16 output. ` +
        'Configure a WAV-capable TTS provider.';
      return { ok: false, reason: this.lastDeliveryReason };
    }
    const samples = extractPcm16Mono8kFromWav(Buffer.from(synthesis.audioBase64, 'base64'));
    if (!samples) {
      this.lastDeliveryReason = 'TTS WAV payload is not 16-bit linear PCM';
      return { ok: false, reason: this.lastDeliveryReason };
    }
    const frames = chunkMulawFrames(mulawEncodeBuffer(
      Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength),
    ));
    for (const frame of frames) {
      this.socket.send(encodeTwilioMediaFrame(this.streamSid, frame.toString('base64')));
    }
    this.markCounter += 1;
    const mark = `twilio-reply-${this.markCounter}`;
    this.socket.send(encodeTwilioMarkFrame(this.streamSid, mark));
    this.lastDeliveryReason = null;
    return { ok: true, framesSent: frames.length, mark };
  }

  /** Record Twilio's ack of one of our playback marks (protocol bookkeeping). */
  public recordMarkAck(name: string | null): void {
    this.lastMarkAck = name;
  }

  /** Flush any buffered inbound audio through the engine (forced end of utterance). */
  public async flushPendingAudio(endOfUtterance: boolean): Promise<void> {
    if (this.pendingPcmSamples === 0) {
      if (endOfUtterance) {
        // Nothing buffered locally, but the engine may still hold a partial
        // utterance: a forced empty tick flushes it.
        await this.ingestWindow('', true);
      }
      return;
    }
    const window = this.takeWindow(this.pendingPcmSamples);
    const samples = new Int16Array(window.buffer, window.byteOffset, Math.floor(window.length / 2));
    const wav = pcmInt16ToWav(samples, { sampleRate: TWILIO_PCM_SAMPLE_RATE });
    await this.ingestWindow(wav.toString('base64'), endOfUtterance);
  }

  /** Clear Twilio's playback buffer (used when the call ends mid-playback). */
  public clearPlayback(): void {
    if (this.socket && this.streamSid) {
      this.socket.send(encodeTwilioClearFrame(this.streamSid));
    }
  }

  public snapshot(): TwilioCallSnapshot {
    return {
      callSid: this.callSid,
      from: this.from,
      to: this.to,
      phase: this.phase,
      streamSid: this.streamSid,
      duplexSessionId: this.duplexSessionId,
      connected: this.socket !== null,
      windowsIngested: this.windowsIngested,
      silenceWindowsIngested: this.silenceWindowsIngested,
      lastReplyText: this.lastReplyText,
      lastDeliveryReason: this.lastDeliveryReason,
      lastMarkAck: this.lastMarkAck,
    };
  }

  private takeWindow(sampleCount: number): Buffer {
    const joined = Buffer.concat(this.pendingPcmChunks);
    this.pendingPcmChunks = [];
    const window = joined.subarray(0, sampleCount * 2);
    const remainder = joined.subarray(window.length);
    if (remainder.length > 0) {
      this.pendingPcmChunks.push(remainder);
      this.pendingPcmSamples = Math.floor(remainder.length / 2);
    } else {
      this.pendingPcmSamples = 0;
    }
    return window;
  }

  private async ingestWindow(audioBase64: string, endOfUtterance: boolean): Promise<void> {
    if (!this.duplexSessionId) {
      // No duplex session (never started): the audio is dropped honestly —
      // there is nothing to feed and the record keeps the honest count.
      return;
    }
    this.windowsIngested += 1;
    await this.media.ingestAudioChunk({
      sessionId: this.duplexSessionId,
      audioBase64,
      ...(audioBase64 ? { mimeType: 'audio/wav', fileName: 'twilio-call-chunk.wav' } : {}),
      endOfUtterance,
    });
  }
}
