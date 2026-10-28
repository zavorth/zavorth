/**
 * TwilioGateway (P9/Twilio) — the telephone channel: phone calls as
 * governed sessions.
 *
 * INBOUND (the answer webhook): Twilio POSTs the call metadata; the gateway
 * validates X-Twilio-Signature (HMAC-SHA1 over the exact URL + sorted POST
 * params), then consults the channel policy — an unadmitted caller is
 * refused with <Reject> and never reaches the spine. An admitted caller is
 * bridged with <Connect><Stream> into the duplex voice engine's media
 * stream, and the caller metadata is recorded so the stream binds the call
 * to its caller without trusting the wire a second time.
 *
 * INBOUND (the media stream): two honest compositions exist, selected by
 * construction:
 *   - governed (default): each call becomes a TwilioCallSession whose every
 *     assembled utterance is routed through the shared approval spine —
 *     the exact path every channel uses (allowlist, audit, broker);
 *   - engine port (composition root): a voicePort (or an agentHandler the
 *     root owns) wires the shipped TwilioEngineVoicePort, and transport
 *     sessions report voiceWired honestly.
 *
 * OUTBOUND (the delivery law): a reply addressed to a live callSid is
 * SPOKEN on the call (TTS → μ-law frames); the channel places no new calls
 * in-package (the zero-SDK law), so anything else without a live call is an
 * honest failure — never a phantom queue entry.
 */

import path from 'node:path';
import os from 'node:os';
import {
  WebhookGateway,
  type ChannelGatewayDeliveryResult,
  type WebhookGatewayMode,
  type WebhookGatewayOptions,
} from '../../../../../infrastructure/gateway/src/gateways/WebhookGateway.js';
import type { ChannelAdapterStatus } from '../../../../../contracts/channel/ChannelMeshContract.js';
import {
  readTwilioEnvironment,
  resolveTwilioMediaStreamUrl,
  readTwilioGracePeriodMs,
  type TwilioEnvironmentConfig,
} from './twilioEnvironmentConfig.js';
import { validateTwilioSignature } from './twilioSignature.js';
import { buildConnectStreamTwiml, buildRejectTwiml } from './twilioTwiml.js';
import { parseTwilioMediaStreamFrame, type TwilioMediaStreamFrame } from './twilioMediaStreamProtocol.js';
import {
  TwilioMediaStreamService,
  type TwilioMediaStreamConnection,
} from './TwilioMediaStreamService.js';
import { createTwilioEngineVoicePort } from './TwilioEngineVoicePort.js';
import type { TwilioVoiceDuplexPort } from './TwilioVoiceDuplexPort.js';
import type { VoiceDuplexAgentHandler } from '../../../voice/VoiceRealtimeDuplexSession.js';
import { getVoiceRealtimeDuplexSessionService, type VoiceRealtimeDuplexSessionService } from '../../../voice/VoiceRealtimeDuplexSession.js';
import { getVoiceMediaStreamDuplexService, type VoiceMediaStreamDuplexService } from '../../../voice/VoiceMediaStreamDuplex.js';
import { getVoiceTtsSynthesizeService } from '../../../voice/VoiceTtsSynthesizeService.js';
import {
  TwilioCallSession,
  realTwilioCallClock,
  type TwilioCallClock,
  type TwilioCallSnapshot,
  type TwilioCallSpine,
  type TwilioMediaStreamSocket,
  type TwilioTtsPort,
} from './TwilioCallSession.js';

/** The answer webhook path Twilio is configured to call. */
export const TWILIO_VOICE_WEBHOOK_PATH = '/api/webhooks/twilio/voice';

export interface TwilioGatewayOptions extends WebhookGatewayOptions {
  environment?: NodeJS.ProcessEnv;
  /** Explicit voice port (composition root) — selects the engine-port mode. */
  voicePort?: TwilioVoiceDuplexPort | null;
  /**
   * The duplex agent handler (composition root privilege). When present
   * without an explicit voicePort, the gateway wires the shipped engine
   * port — the transport leg speaks real duplex voice.
   */
  agentHandler?: VoiceDuplexAgentHandler | null;
  /** Overrides for the engine seams — the governed mode's test surface. */
  duplex?: VoiceRealtimeDuplexSessionService;
  media?: VoiceMediaStreamDuplexService;
  tts?: TwilioTtsPort;
  clock?: TwilioCallClock;
  gracePeriodMs?: number;
  mediaStreams?: TwilioMediaStreamService;
}

/** The honest answer-webhook outcome: what the HTTP layer returns to Twilio. */
export interface TwilioVoiceWebhookResult {
  /** The HTTP status the transport answers with. */
  status: number;
  /** True only when the caller was admitted and bridged. */
  admitted: boolean;
  /** The TwiML body (null when the transport answers without TwiML). */
  twiml: string | null;
  /** Honest, secret-free diagnosis for logs and tests. */
  reason: string | null;
}

/** One accepted media stream WebSocket — governed or engine-port mode. */
export interface TwilioStreamConnection {
  /** Handle one inbound text frame from Twilio, in arrival order. */
  handleText(text: string): Promise<void>;
  /** The socket died: the call enters its grace window. */
  close(): void;
}

export class TwilioGateway extends WebhookGateway {
  public readonly id = 'twilio';
  public readonly name = 'Twilio';
  public readonly type = 'duplex' as const;
  public readonly mode: WebhookGatewayMode = 'webhook';

  private readonly envConfig: TwilioEnvironmentConfig | null;
  private readonly gracePeriodMs: number;
  private readonly voicePort: TwilioVoiceDuplexPort | null;
  private readonly mediaStreams: TwilioMediaStreamService;
  private readonly governedCalls = new Map<string, TwilioCallSession>();
  private readonly duplexOverride: VoiceRealtimeDuplexSessionService | null;
  private readonly mediaOverride: VoiceMediaStreamDuplexService | null;
  private readonly ttsOverride: TwilioTtsPort | null;
  private readonly clockOverride: TwilioCallClock | null;

  /**
   * The approval spine this channel routes every recognized utterance
   * through — the same onMessageReceived path a2a and x feed.
   */
  private readonly callSpine: TwilioCallSpine = {
    routeCallUtterance: async (input) =>
      this.onMessageReceived({
        twilioCallSid: input.callSid,
        twilioFrom: input.from,
        twilioTo: input.to,
        text: input.text,
      }),
  };

  constructor(options: TwilioGatewayOptions = {} as TwilioGatewayOptions) {
    const environment = options.environment ?? process.env;
    super({
      ...options,
      outboxDir: options.outboxDir || path.join(os.tmpdir(), 'zavorth-twilio-outbox'),
      statusFile: options.statusFile || path.join(os.tmpdir(), 'zavorth-twilio-status.json'),
    });
    this.envConfig = readTwilioEnvironment(environment);
    this.gracePeriodMs =
      options.gracePeriodMs ?? this.envConfig?.gracePeriodMs ?? readTwilioGracePeriodMs(environment);
    this.voicePort =
      options.voicePort
      ?? (options.agentHandler ? createTwilioEngineVoicePort({ agentHandler: options.agentHandler }) : null);
    this.mediaStreams =
      options.mediaStreams
      ?? new TwilioMediaStreamService({ voicePort: this.voicePort, gracePeriodMs: this.gracePeriodMs });
    this.duplexOverride = options.duplex ?? null;
    this.mediaOverride = options.media ?? null;
    this.ttsOverride = options.tts ?? null;
    this.clockOverride = options.clock ?? null;
  }

  // ---- base contract ------------------------------------------------------

  protected resolveOutboxDir(): string {
    return path.join(os.tmpdir(), 'zavorth-twilio-outbox');
  }

  protected resolveStatusFile(): string {
    return path.join(os.tmpdir(), 'zavorth-twilio-status.json');
  }

  public resolveConfigured(): boolean {
    return this.envConfig !== null;
  }

  public resolveEnabled(): boolean {
    return this.resolveConfigured();
  }

  public describe(): ChannelAdapterStatus {
    const configured = this.resolveConfigured();
    return {
      ...this.buildDefaultDescribe(),
      webhookPath: TWILIO_VOICE_WEBHOOK_PATH,
      doctorCommand: '/channels doctor twilio',
      operatorNextStep: configured
        ? 'Twilio voice webhook active; inbound calls bridge into governed duplex voice sessions.'
        : 'Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_PHONE_NUMBER to let the agent take phone calls.',
    };
  }

  protected extractInboundPayload(webhookPayload: Record<string, unknown>): {
    userId: string;
    chatId: string;
    rawText: string;
    messageId?: string | null;
    isGroup?: boolean;
    fields?: Record<string, unknown>;
  } | null {
    const callSid = String(webhookPayload.twilioCallSid ?? '').trim();
    const text = String(webhookPayload.text ?? '').trim();
    if (!callSid || !text) {
      return null;
    }
    const from = String(webhookPayload.twilioFrom ?? '').trim();
    const to = String(webhookPayload.twilioTo ?? '').trim();
    return {
      userId: from || 'twilio-caller',
      chatId: callSid,
      rawText: text,
      messageId: null,
      isGroup: false,
      fields: { twilioCallSid: callSid, twilioFrom: from, twilioTo: to },
    };
  }

  // ---- the answer webhook ---------------------------------------------------

  /**
   * One inbound call: validate the wire signature, admit the caller through
   * the channel policy, and answer with the honest TwiML — <Connect><Stream>
   * for an admitted caller, <Reject> for anyone else.
   */
  public async handleVoiceWebhook(input: {
    requestUrl: string;
    signature: string | null | undefined;
    params: Record<string, string>;
  }): Promise<TwilioVoiceWebhookResult> {
    const config = this.envConfig;
    if (!config) {
      return {
        status: 503,
        admitted: false,
        twiml: null,
        reason: 'Twilio is not configured in this runtime.',
      };
    }
    const signatureValid = validateTwilioSignature({
      authToken: config.authToken,
      requestUrl: input.requestUrl,
      params: input.params,
      signature: input.signature,
    });
    if (!signatureValid) {
      return {
        status: 403,
        admitted: false,
        twiml: null,
        reason: 'X-Twilio-Signature did not validate against the configured auth token.',
      };
    }
    const callSid = String(input.params.CallSid ?? '').trim();
    const from = String(input.params.From ?? '').trim();
    const to = String(input.params.To ?? '').trim();
    if (!callSid || !from) {
      return {
        status: 400,
        admitted: false,
        twiml: null,
        reason: 'The answer webhook requires CallSid and From.',
      };
    }
    const admitted = await this.policyManager.verifyAccess(this.id, from);
    if (!admitted) {
      this.auditLogger.logChannelAccessDecision({
        event: 'channel_call_blocked',
        decision: 'blocked',
        channel: this.id,
        chatId: callSid,
        isGroup: false,
        channelUserId: from,
        channelUserIdAllowed: false,
        reason: 'unauthorized_caller',
        triggerType: 'none',
      });
      return {
        status: 200,
        admitted: false,
        twiml: buildRejectTwiml(),
        reason: 'The caller is not admitted by the channel policy; the call is rejected without bridging.',
      };
    }
    this.mediaStreams.recordCallContext(callSid, { from, to });
    return {
      status: 200,
      admitted: true,
      twiml: buildConnectStreamTwiml(resolveTwilioMediaStreamUrl(config, input.requestUrl)),
      reason: null,
    };
  }

  // ---- the media stream leg -------------------------------------------------

  /**
   * Open one media stream WebSocket. Engine-port mode (a voicePort was
   * wired) delegates to the transport service; the default governed mode
   * runs the call through the approval spine.
   */
  public openMediaStreamConnection(send: (text: string) => void): TwilioStreamConnection {
    if (this.voicePort) {
      return this.mediaStreams.openConnection(send);
    }
    return this.openGovernedStreamConnection(send);
  }

  /** Honest live-call diagnostics (no secrets, no fabricated state). */
  public listCallSnapshots(): TwilioCallSnapshot[] {
    return [...this.governedCalls.values()].map((call) => call.snapshot());
  }

  /** End every live call now (gateway shutdown — no grace theatre). */
  public async shutdown(): Promise<void> {
    await super.shutdown();
    for (const call of [...this.governedCalls.values()]) {
      call.finalize();
    }
    await this.mediaStreams.finalizeAll();
  }

  // ---- outbound --------------------------------------------------------------

  /**
   * The Twilio delivery law: a reply addressed to a live callSid is spoken
   * on that call; the channel places no new calls in-package (zero-SDK
   * law), so anything else is an honest failure — never a phantom queue
   * entry. An unconfigured send keeps the universal channel law: the local
   * outbox receipt.
   */
  public async sendMessage(
    outboundPayload: Record<string, unknown> | string,
  ): Promise<ChannelGatewayDeliveryResult> {
    if (!this.resolveConfigured()) {
      return super.sendMessage(outboundPayload);
    }
    const record = typeof outboundPayload === 'object' && outboundPayload !== null ? outboundPayload : {};
    const chatId = String(record.chatId ?? record.to ?? '').trim();
    const message =
      typeof outboundPayload === 'string' ? outboundPayload : String(record.text ?? '').trim();
    const call = chatId ? this.governedCalls.get(chatId) : undefined;
    if (call) {
      const spoken = await call.speakReply(message);
      if (spoken.ok) {
        this.markOutbound();
        return { ok: true, status: 'delivered', transport: 'twilio:call' };
      }
      this.recordError(spoken.reason);
      return { ok: false, status: 'failed', transport: 'twilio:call', reason: spoken.reason };
    }
    return {
      ok: false,
      status: 'failed',
      transport: 'twilio:call',
      reason:
        'Twilio delivery requires a live call (chatId = CallSid); the channel places no new calls in-package.',
    };
  }

  // ---- the governed stream connection ----------------------------------------

  private openGovernedStreamConnection(send: (text: string) => void): TwilioStreamConnection {
    let call: TwilioCallSession | null = null;
    let ignoredFrames = 0;
    // The socket the call session speaks on; closing it is a stream drop.
    const socket: TwilioMediaStreamSocket = {
      send,
      close: () => {
        void call?.streamDropped();
      },
    };
    const connection: TwilioStreamConnection = {
      handleText: async (text: string): Promise<void> => {
        const frame = parseTwilioMediaStreamFrame(text);
        if (!frame) {
          // Not a recognizable Twilio media stream event: counted, never guessed.
          ignoredFrames += 1;
          return;
        }
        switch (frame.event) {
          case 'connected':
            return;
          case 'start':
            call = this.adoptGovernedCall(frame, socket);
            return;
          case 'media':
            await call?.ingestInboundMedia(frame.media.payload);
            return;
          case 'stop':
            await call?.streamDropped();
            return;
          case 'mark':
            call?.recordMarkAck(frame.mark?.name ?? null);
            return;
        }
      },
      close: () => {
        void call?.streamDropped();
      },
    };
    return connection;
  }

  /**
   * Bind the stream's start frame to the governed call: a live or
   * grace-held call re-adopts its surviving duplex session; a fresh callSid
   * births a new call session bound to the caller the answer webhook
   * admitted.
   */
  private adoptGovernedCall(
    frame: Extract<TwilioMediaStreamFrame, { event: 'start' }>,
    socket: TwilioMediaStreamSocket,
  ): TwilioCallSession {
    const callSid = frame.start.callSid;
    const streamSid = frame.start.streamSid;
    const existing = this.governedCalls.get(callSid);
    if (existing && existing.currentPhase !== 'finalized') {
      existing.startOrAdoptStream(streamSid, socket);
      return existing;
    }
    const context = this.mediaStreams.consumeCallContext(callSid);
    const call = new TwilioCallSession({
      callSid,
      from: context?.from ?? '',
      to: context?.to ?? '',
      spine: this.callSpine,
      duplex: this.duplexOverride ?? getVoiceRealtimeDuplexSessionService(),
      media: this.mediaOverride ?? getVoiceMediaStreamDuplexService(),
      tts: this.ttsOverride ?? this.defaultTtsPort(),
      clock: this.clockOverride ?? realTwilioCallClock,
      gracePeriodMs: this.gracePeriodMs,
      onFinalize: (finalized) => {
        this.governedCalls.delete(finalized.callSid);
      },
    });
    this.governedCalls.set(callSid, call);
    call.startOrAdoptStream(streamSid, socket);
    return call;
  }

  /** The engine's TTS service behind the call session's port. */
  private defaultTtsPort(): TwilioTtsPort {
    const tts = getVoiceTtsSynthesizeService();
    return {
      synthesize: (input) => tts.synthesize(input),
    };
  }
}
