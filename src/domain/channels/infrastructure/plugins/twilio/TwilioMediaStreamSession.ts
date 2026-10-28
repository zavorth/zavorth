/**
 * TwilioMediaStreamSession — the per-call transport state machine.
 *
 * One session per CallSid: it decodes inbound μ-law frames into PCM16
 * windows for the voice port, encodes reply audio back into μ-law media
 * frames, and owns the stream-drop grace window. When Twilio drops the
 * WebSocket (network hiccup, brief reconnect), the session — including
 * the engine-bound duplex voice session — stays alive for the configured
 * grace period; a stream that resumes within the window rebinds to the
 * same voice session, and only after the window expires is the session
 * finalized for good. Every state is visible in the honest snapshot.
 */

import {
  chunkMulawFrames,
  mulawDecodeBuffer,
  mulawEncodeBuffer,
} from './twilioAudio.js';
import {
  encodeTwilioClearFrame,
  encodeTwilioMarkFrame,
  encodeTwilioMediaFrame,
} from './twilioMediaStreamProtocol.js';
import type { TwilioVoiceDuplexHandle, TwilioVoiceDuplexPort } from './TwilioVoiceDuplexPort.js';

export type TwilioMediaStreamPhase = 'streaming' | 'grace' | 'ended';

/** 500 ms of 8 kHz mono PCM16 (8000 bytes) per engine ingest window. */
export const TWILIO_INGEST_WINDOW_BYTES = 8000;

export interface TwilioMediaStreamSnapshot {
  readonly callSid: string;
  readonly streamSid: string;
  readonly from: string;
  readonly to: string;
  readonly phase: TwilioMediaStreamPhase;
  readonly gracePeriodMs: number;
  readonly graceUntilMs: number | null;
  readonly voiceWired: boolean;
  readonly duplexSessionId: string | null;
  readonly inboundMulawBytes: number;
  readonly outboundMulawBytes: number;
  readonly droppedConnections: number;
  readonly startedAtMs: number;
  readonly updatedAtMs: number;
  readonly lastError: string | null;
}

export interface TwilioMediaStreamSessionOptions {
  readonly streamSid: string;
  readonly callSid: string;
  readonly from: string;
  readonly to: string;
  readonly gracePeriodMs: number;
  readonly voicePort: TwilioVoiceDuplexPort | null;
  readonly now?: () => number;
  /** Invoked once when the grace window expires (the service prunes the map). */
  readonly onFinalized?: (session: TwilioMediaStreamSession) => void;
}

export class TwilioMediaStreamSession {
  private streamSidValue: string;
  private phaseValue: TwilioMediaStreamPhase = 'streaming';
  private readonly voicePort: TwilioVoiceDuplexPort | null;
  private voiceHandle: TwilioVoiceDuplexHandle | null = null;
  private readonly gracePeriodMs: number;
  private graceUntilMs: number | null = null;
  private graceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly now: () => number;
  private readonly onFinalized: (session: TwilioMediaStreamSession) => void;
  private transportSend: ((text: string) => void) | null = null;
  private inboundWindow: Buffer[] = [];
  private inboundWindowBytes = 0;
  private inboundMulawBytes = 0;
  private outboundMulawBytes = 0;
  private droppedConnections = 0;
  private readonly startedAtMs: number;
  private updatedAtMs: number;
  private lastError: string | null = null;

  public constructor(options: TwilioMediaStreamSessionOptions) {
    this.streamSidValue = options.streamSid;
    this.callSid = options.callSid;
    this.from = options.from;
    this.to = options.to;
    this.gracePeriodMs = options.gracePeriodMs;
    this.voicePort = options.voicePort;
    this.now = options.now ?? (() => Date.now());
    this.onFinalized = options.onFinalized ?? (() => undefined);
    this.startedAtMs = this.now();
    this.updatedAtMs = this.startedAtMs;
  }

  public readonly callSid: string;
  public readonly from: string;
  public readonly to: string;

  public get streamSid(): string {
    return this.streamSidValue;
  }

  public get phase(): TwilioMediaStreamPhase {
    return this.phaseValue;
  }

  public get snapshot(): TwilioMediaStreamSnapshot {
    return {
      callSid: this.callSid,
      streamSid: this.streamSidValue,
      from: this.from,
      to: this.to,
      phase: this.phaseValue,
      gracePeriodMs: this.gracePeriodMs,
      graceUntilMs: this.graceUntilMs,
      voiceWired: this.voiceHandle !== null,
      duplexSessionId: this.voiceHandle?.duplexSessionId ?? null,
      inboundMulawBytes: this.inboundMulawBytes,
      outboundMulawBytes: this.outboundMulawBytes,
      droppedConnections: this.droppedConnections,
      startedAtMs: this.startedAtMs,
      updatedAtMs: this.updatedAtMs,
      lastError: this.lastError,
    };
  }

  /** Bind the WebSocket text sender this session answers on. */
  public bindTransport(send: (text: string) => void): void {
    this.transportSend = send;
  }

  /**
   * Open the engine voice session for this call. Idempotent — the handle
   * survives grace, so a resumed stream never reopens it. When no voice
   * port is wired the session stays honest (`voiceWired: false`) and keeps
   * transporting audio without fabricating agent turns.
   */
  public async attachVoice(): Promise<void> {
    if (this.voiceHandle || !this.voicePort) {
      return;
    }
    try {
      this.voiceHandle = await this.voicePort.openSession({
        callSid: this.callSid,
        from: this.from,
        to: this.to,
        onReplyPcm16: (pcm16Le) => {
          // Encodes, delivers on the bound transport, and counts the frames.
          this.replyPcm16(pcm16Le);
        },
      });
    } catch (error: unknown) {
      this.lastError = `voice session open failed: ${error instanceof Error ? error.message : String(error)}`;
    }
    this.touch();
  }

  /** Decode one inbound base64 μ-law payload and feed the ingest window. */
  public async ingestMulawPayload(payloadBase64: string): Promise<void> {
    if (this.phaseValue === 'ended') {
      return;
    }
    const mulaw = Buffer.from(payloadBase64, 'base64');
    this.inboundMulawBytes += mulaw.length;
    if (!this.voiceHandle) {
      // No engine session: transport accounting only, never a fabricated turn.
      this.touch();
      return;
    }
    const pcm16 = mulawDecodeBuffer(mulaw);
    this.inboundWindow.push(pcm16);
    this.inboundWindowBytes += pcm16.length;
    while (this.inboundWindowBytes >= TWILIO_INGEST_WINDOW_BYTES) {
      await this.flushWindow(TWILIO_INGEST_WINDOW_BYTES);
    }
    this.touch();
  }

  /**
   * Encode reply PCM16 as μ-law media frames (20 ms each) and send them on
   * the bound transport. Returns the frames — the sender may also use them
   * for diagnostics or tests.
   */
  public replyPcm16(pcm16Le: Buffer): string[] {
    if (this.phaseValue === 'ended' || !this.streamSidValue) {
      return [];
    }
    const frames: string[] = [];
    for (const frame of chunkMulawFrames(mulawEncodeBuffer(pcm16Le))) {
      const encoded = encodeTwilioMediaFrame(
        this.streamSidValue,
        frame.toString('base64'),
      );
      this.outboundMulawBytes += frame.length;
      frames.push(encoded);
    }
    this.deliver(frames);
    this.touch();
    return frames;
  }

  /** Flush the Twilio playback buffer and mark the drain point. */
  public clearPlayback(): string[] {
    if (this.phaseValue === 'ended' || !this.streamSidValue) {
      return [];
    }
    const frames = [
      encodeTwilioClearFrame(this.streamSidValue),
      encodeTwilioMarkFrame(this.streamSidValue, 'twilio-cleared'),
    ];
    this.deliver(frames);
    this.touch();
    return frames;
  }

  /**
   * The stream dropped: hold the session — voice session included — for the
   * grace window so a brief hiccup can resume instead of killing the call.
   */
  public beginGrace(): void {
    if (this.phaseValue !== 'streaming') {
      return;
    }
    this.phaseValue = 'grace';
    this.droppedConnections += 1;
    this.graceUntilMs = this.now() + this.gracePeriodMs;
    this.transportSend = null;
    this.graceTimer = setTimeout(() => {
      void this.finalize();
    }, this.gracePeriodMs);
    this.graceTimer.unref?.();
    this.touch();
  }

  /**
   * Rebind a (re)connected stream to this session. Returns false when the
   * session is no longer resumable (already finalized).
   */
  public resume(streamSid: string): boolean {
    if (this.phaseValue === 'ended') {
      return false;
    }
    this.streamSidValue = streamSid;
    this.phaseValue = 'streaming';
    this.graceUntilMs = null;
    if (this.graceTimer) {
      clearTimeout(this.graceTimer);
      this.graceTimer = null;
    }
    this.touch();
    return true;
  }

  /** Finalize for good: flush the ingest window, end the voice session. */
  public async finalize(): Promise<void> {
    if (this.phaseValue === 'ended') {
      return;
    }
    if (this.graceTimer) {
      clearTimeout(this.graceTimer);
      this.graceTimer = null;
    }
    this.graceUntilMs = null;
    if (this.inboundWindowBytes > 0 && this.voiceHandle) {
      await this.flushWindow(this.inboundWindowBytes);
    }
    this.phaseValue = 'ended';
    this.transportSend = null;
    if (this.voiceHandle) {
      try {
        await this.voiceHandle.end();
      } catch (error: unknown) {
        this.lastError = `voice session end failed: ${error instanceof Error ? error.message : String(error)}`;
      }
    }
    this.touch();
    this.onFinalized(this);
  }

  private async flushWindow(bytes: number): Promise<void> {
    const handle = this.voiceHandle;
    const buffered = Buffer.concat(this.inboundWindow);
    if (!handle) {
      this.inboundWindow = [];
      this.inboundWindowBytes = 0;
      return;
    }
    const window = buffered.subarray(0, bytes);
    const remainder = buffered.subarray(bytes);
    this.inboundWindow = remainder.length > 0 ? [remainder] : [];
    this.inboundWindowBytes = remainder.length;
    try {
      await handle.ingestPcm16Chunk(window);
    } catch (error: unknown) {
      this.lastError = `voice ingest failed: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  private deliver(frames: string[]): void {
    const send = this.transportSend;
    if (!send) {
      return;
    }
    for (const frame of frames) {
      send(frame);
    }
  }

  private touch(): void {
    this.updatedAtMs = this.now();
  }
}
