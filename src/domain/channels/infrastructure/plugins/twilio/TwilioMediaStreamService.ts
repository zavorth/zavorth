/**
 * TwilioMediaStreamService — owns the media stream connections and the
 * per-call session map for one gateway.
 *
 * The HTTP server in front of the gateway opens one connection per
 * accepted WebSocket (`openConnection(send)`), pumps every text frame
 * through `handleText`, and calls `close()` when the socket dies. The
 * service parses frames with the protocol module, binds each stream to
 * the session for its CallSid, resumes sessions still inside their
 * stream-drop grace window, and prunes sessions once they finalize.
 */

import {
  parseTwilioMediaStreamFrame,
  type TwilioMediaStreamFrame,
} from './twilioMediaStreamProtocol.js';
import {
  TwilioMediaStreamSession,
  type TwilioMediaStreamSnapshot,
} from './TwilioMediaStreamSession.js';
import type { TwilioVoiceDuplexPort } from './TwilioVoiceDuplexPort.js';
import { readTwilioGracePeriodMs } from './twilioEnvironmentConfig.js';

export interface TwilioMediaStreamServiceOptions {
  /** The engine voice port; null keeps the transport honest without audio. */
  readonly voicePort?: TwilioVoiceDuplexPort | null;
  /** Stream-drop grace window override (defaults to the env-configured one). */
  readonly gracePeriodMs?: number;
  readonly now?: () => number;
}

/** Caller metadata recorded at the answer webhook, consumed at stream start. */
export interface TwilioCallContext {
  readonly from: string;
  readonly to: string;
}

/** Upper bound on remembered call contexts (answered calls that never streamed). */
const MAX_CALL_CONTEXTS = 256;

/** One accepted media stream WebSocket. */
export class TwilioMediaStreamConnection {
  private session: TwilioMediaStreamSession | null = null;
  private ignoredFrames = 0;

  public constructor(
    private readonly service: TwilioMediaStreamService,
    private readonly send: (text: string) => void,
  ) {}

  /** Handle one inbound text frame from Twilio, in arrival order. */
  public async handleText(text: string): Promise<void> {
    const frame = parseTwilioMediaStreamFrame(text);
    if (!frame) {
      // Not a recognizable Twilio media stream event: counted, never guessed.
      this.ignoredFrames += 1;
      return;
    }
    switch (frame.event) {
      case 'connected':
        return;
      case 'start':
        await this.handleStart(frame);
        return;
      case 'media':
        await this.session?.ingestMulawPayload(frame.media.payload);
        return;
      case 'stop':
        this.session?.beginGrace();
        return;
      case 'mark':
        return;
    }
  }

  /** The socket closed: the session enters its grace window. */
  public close(): void {
    this.session?.beginGrace();
  }

  /** Frames this connection discarded as unparseable (diagnostics). */
  public get ignoredFrameCount(): number {
    return this.ignoredFrames;
  }

  private async handleStart(frame: Extract<TwilioMediaStreamFrame, { event: 'start' }>): Promise<void> {
    const callSid = frame.start.callSid;
    const streamSid = frame.start.streamSid;
    const existing = this.service.sessions.get(callSid);
    if (existing && existing.phase !== 'ended') {
      // A stream for a live or grace-held call: rebind (resume). The voice
      // session survives — a hiccup must not kill the call.
      existing.resume(streamSid);
      existing.bindTransport(this.send);
      this.session = existing;
      return;
    }
    // The start frame carries no caller metadata; the answer webhook
    // recorded it when the approval spine admitted the call.
    const context = this.service.consumeCallContext(callSid);
    const session = new TwilioMediaStreamSession({
      streamSid,
      callSid,
      from: context?.from ?? '',
      to: context?.to ?? '',
      gracePeriodMs: this.service.gracePeriodMs,
      voicePort: this.service.voicePort,
      now: this.service.now,
      onFinalized: (finalized) => {
        this.service.pruneSession(finalized);
      },
    });
    session.bindTransport(this.send);
    this.service.sessions.set(callSid, session);
    this.session = session;
    await session.attachVoice();
  }
}

export class TwilioMediaStreamService {
  public readonly sessions = new Map<string, TwilioMediaStreamSession>();
  private readonly callContexts = new Map<string, TwilioCallContext>();
  public readonly voicePort: TwilioVoiceDuplexPort | null;
  public readonly gracePeriodMs: number;
  public readonly now: () => number;

  public constructor(options: TwilioMediaStreamServiceOptions = {}) {
    this.voicePort = options.voicePort ?? null;
    this.gracePeriodMs = options.gracePeriodMs ?? readTwilioGracePeriodMs();
    this.now = options.now ?? (() => Date.now());
  }

  /** Record caller metadata at answer time so stream start can bind it. */
  public recordCallContext(callSid: string, context: TwilioCallContext): void {
    if (this.callContexts.size >= MAX_CALL_CONTEXTS) {
      const oldestKey = this.callContexts.keys().next().value;
      if (oldestKey) {
        this.callContexts.delete(oldestKey);
      }
    }
    this.callContexts.set(callSid, context);
  }

  /** Consume caller metadata when the media stream starts. */
  public consumeCallContext(callSid: string): TwilioCallContext | null {
    const context = this.callContexts.get(callSid);
    if (context) {
      this.callContexts.delete(callSid);
      return context;
    }
    return null;
  }

  /** Open one media stream connection bound to the given text sender. */
  public openConnection(send: (text: string) => void): TwilioMediaStreamConnection {
    return new TwilioMediaStreamConnection(this, send);
  }

  /** Honest live-session diagnostics (no secrets, no fabricated state). */
  public listSessionSnapshots(): TwilioMediaStreamSnapshot[] {
    return [...this.sessions.values()].map((session) => session.snapshot);
  }

  /** End every session immediately (gateway shutdown — no grace theatre). */
  public async finalizeAll(): Promise<void> {
    for (const session of [...this.sessions.values()]) {
      await session.finalize();
    }
  }

  /** @internal — called by connections when a session finalizes. */
  public pruneSession(session: TwilioMediaStreamSession): void {
    if (this.sessions.get(session.callSid) === session) {
      this.sessions.delete(session.callSid);
    }
  }
}
