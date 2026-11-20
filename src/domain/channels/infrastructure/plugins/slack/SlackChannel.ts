/**
 * SlackChannel — canonical Slack channel transport (Phase C4.2).
 *
 * Mirrors the TelegramChannel gold standard exactly:
 * - The channel only DECLARES its capabilities (pacing, text, media,
 *   interaction, rich). Anti-ban pacing / rate-limit protection is owned by
 *   the Zavorth core and enforced centrally — this transport never throttles,
 *   sleeps or retries on its own.
 * - Ingress is fail-closed: missing channel, unauthorized actor, barrier
 *   refusal or unparseable interaction all collapse to `null` — never to a
 *   partially normalized event.
 * - Zero cross-domain edges: canonical types come from src/domain/channels
 *   (plus the spec-mandated AgentActionBarrier); the runtime event bus is
 *   the shared ChannelRuntimeEventBusPort. This file never imports
 *   src/contracts (Rule M9) and never imports the execution domain.
 * - Slack HTTP is never performed here: a SlackTransportApi is injected
 *   (composition root / tests provide the binding).
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
  ChannelParseSurfaceInteractionInput,
  ChannelSemanticInteractionEvent,
  ChannelSurfaceOpsPort,
} from '../../../application/surface-ports/ChannelSurfaceOpsPort.js';
import type {
  CanonicalAgentResponse,
  CentralChannelRuntimeContract,
} from '../../channel-core/CentralChannelRuntimeContract.js';
import type { AgentActionBarrier } from '../../../../agent-control/AgentActionBarrier.js';
import type { ChannelRuntimeEventBusPort } from '../../../domain/ports/ChannelRuntimeEventBusPort.js';
import { isOwnerIdentity } from '../../../../governance/domain/actors/OwnerAuthority.js';

/** Canonical channel identity used across session ids, surfaces and events. */
export const SLACK_CHANNEL_ID = 'slack';
export const SLACK_SURFACE = 'slack';

/** Slack documented per-message text ceiling (chat.postMessage text field). */
export const SLACK_MESSAGE_MAX_LENGTH = 40_000;

/**
 * Central pacing floor consumed by the core's edit scheduler. The channel
 * declares the value; it never enforces it (anti-ban pacing is core-owned).
 */
export const SLACK_MIN_EDIT_INTERVAL_MS = 1000;

/** Slack file upload ceiling for a single media payload (1 GB). */
export const SLACK_MAX_PAYLOAD_BYTES = 1024 * 1024 * 1024;

/** Header carrying the v0 HMAC signature on every Slack webhook request. */
export const SLACK_SIGNATURE_HEADER = 'x-slack-signature';

/** Header carrying the unix timestamp used in the signature basestring. */
export const SLACK_REQUEST_TIMESTAMP_HEADER = 'x-slack-request-timestamp';

/** Slack signing protocol version (basestring and signature prefix). */
export const SLACK_SIGNATURE_VERSION = 'v0';

/** Replay protection window: signatures older than 5 minutes are rejected. */
export const SLACK_SIGNATURE_REPLAY_WINDOW_SECONDS = 300;

/** Fixed HMAC context used to normalize signature comparisons to 32 bytes. */
const SLACK_SIGNATURE_HMAC_CONTEXT = 'zavorth.slack.webhook-signature.v1';

/**
 * Declarative capability manifest. The core reads this to plan pacing,
 * chunking, mrkdwn rendering, Block Kit affordances and rich layout; the
 * channel itself never acts on it beyond delivering what it declared.
 */
export interface ChannelCapabilities {
  readonly pacing: {
    /** How streaming progress is surfaced: 'draft' = edit-in-place updates. */
    readonly streamMode: 'draft' | 'final';
    /** Minimum interval between in-place edits (rate-limit protection). */
    readonly minEditIntervalMs: number;
  };
  readonly text: {
    readonly maxMessageLength: number;
    /** Slack mrkdwn. */
    readonly supportsMarkdown: boolean;
  };
  readonly media: {
    readonly supportedTypes: readonly string[];
    readonly maxPayloadBytes: number;
  };
  readonly interaction: {
    /** Block Kit actions. */
    readonly supportsButtons: boolean;
    readonly supportsReactions: boolean;
    readonly supportsThreads: boolean;
  };
  readonly rich: {
    /** Block Kit layout blocks. */
    readonly supportsBlocks: boolean;
    readonly supportsEmbeds: boolean;
  };
}

/** Channel configuration (credentials + inbound allowlist). */
export type SlackChannelConfig = {
  readonly botToken: string;
  readonly signingSecret?: string;
  readonly allowedUserIds?: readonly string[];
};

/** Options accepted by the transport when sending or updating a message. */
export interface SlackSendMessageOptions {
  /** Thread timestamp — set to reply inside a thread. */
  readonly threadTs?: string | null;
  /** Slack reply_broadcast — also post the thread reply to the channel. */
  readonly broadcastReply?: boolean;
}

/** Receipt returned by the transport after a successful send. */
export interface SlackSentMessage {
  readonly messageId: string;
  readonly threadTs?: string | null;
}

/** Input for a media upload through the transport. */
export interface SlackUploadFileInput {
  readonly channelId: string;
  readonly data: Buffer | Uint8Array;
  readonly fileName?: string | null;
  readonly title?: string | null;
  readonly threadTs?: string | null;
}

/** Receipt returned by the transport after a successful upload. */
export interface SlackUploadedFile {
  readonly fileId: string;
}

/**
 * Minimal transport surface the channel needs from Slack (HTTP / Web API
 * boundary). Injected by the composition root or tests; the channel never
 * performs HTTP directly.
 */
export interface SlackTransportApi {
  sendMessage(channelId: string, text: string, options?: SlackSendMessageOptions): Promise<SlackSentMessage>;
  updateMessage(
    channelId: string,
    messageId: string,
    text: string,
    options?: SlackSendMessageOptions,
  ): Promise<void>;
  uploadFile(input: SlackUploadFileInput): Promise<SlackUploadedFile>;
}

/** Dependencies injected into the channel (all core-owned). */
export interface SlackChannelDeps {
  /** Canonical surface operations port (inbound normalization). */
  readonly surfaceOps: ChannelSurfaceOpsPort;
  /** Central channel runtime binding (canonical dispatch / reply spine). */
  readonly centralRuntime: CentralChannelRuntimeContract;
  /** Action barrier gating agent-side ingress actions. */
  readonly barrier: AgentActionBarrier;
  /** Runtime event bus (shared ChannelRuntimeEventBusPort). */
  readonly runtimeEventBus: ChannelRuntimeEventBusPort;
  /** Slack HTTP transport (never performed by the channel itself). */
  readonly transport: SlackTransportApi;
}

/** Ingress action descriptor registered with the action barrier. */
const SLACK_INGRESS_ACTION = {
  toolName: 'slack_ingress',
  surface: SLACK_SURFACE,
} as const;

/**
 * Structural projection of a Slack inbound payload: an Events API message
 * event, a slash command payload, or a Block Kit interactivity payload. The
 * channel narrows `payload: unknown` onto this shape and never depends on
 * Slack SDK runtime objects.
 */
type SlackInboundPayload = {
  readonly channel_id?: string;
  readonly channel?: string | { readonly id?: string } | null;
  readonly user_id?: string;
  readonly user?: string | { readonly id?: string } | null;
  readonly team_id?: string;
  readonly text?: string;
  readonly ts?: string;
  readonly thread_ts?: string;
  readonly event_id?: string;
  readonly command?: string;
  readonly trigger_id?: string;
  readonly actions?: ReadonlyArray<{
    readonly action_id?: string;
    readonly block_id?: string;
    readonly value?: string;
  }> | null;
  readonly event?: {
    readonly channel?: string;
    readonly user?: string;
    readonly text?: string;
    readonly ts?: string;
    readonly thread_ts?: string;
    readonly event_id?: string;
  } | null;
};

function narrowInboundPayload(payload: unknown): SlackInboundPayload {
  if (!payload || typeof payload !== 'object') return {};
  return payload as SlackInboundPayload;
}

function resolveString(value: string | { readonly id?: string } | null | undefined): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && typeof value.id === 'string') return value.id.trim();
  return '';
}

function resolveChannelId(payload: SlackInboundPayload): string {
  const direct = resolveString(payload.channel_id) || resolveString(payload.channel);
  if (direct) return direct;
  const viaEvent = payload.event?.channel;
  return typeof viaEvent === 'string' ? viaEvent.trim() : '';
}

function resolveUserId(payload: SlackInboundPayload): string {
  const direct = resolveString(payload.user_id) || resolveString(payload.user);
  if (direct) return direct;
  const viaEvent = payload.event?.user;
  return typeof viaEvent === 'string' ? viaEvent.trim() : '';
}

function resolveRawInteraction(payload: SlackInboundPayload): string {
  // Slash command payloads carry the command separately (text holds only the
  // arguments), so the command wins and the raw text keeps the prefix the
  // surface parser expects.
  if (typeof payload.command === 'string' && payload.command.trim().length > 0) {
    const args = typeof payload.text === 'string' ? payload.text.trim() : '';
    return `${payload.command.trim()} ${args}`.trim();
  }
  const text = payload.text;
  if (typeof text === 'string' && text.trim().length > 0) return text.trim();
  const viaEvent = payload.event?.text;
  if (typeof viaEvent === 'string' && viaEvent.trim().length > 0) return viaEvent.trim();
  const action = payload.actions?.[0];
  if (action) {
    const value = typeof action.value === 'string' && action.value.trim().length > 0
      ? action.value.trim()
      : (typeof action.action_id === 'string' ? action.action_id.trim() : '');
    if (value) return value;
  }
  return '';
}

function resolveMessageId(payload: SlackInboundPayload): string | null {
  const direct = payload.ts;
  if (typeof direct === 'string' && direct.trim().length > 0) return direct.trim();
  const viaEvent = payload.event?.ts;
  if (typeof viaEvent === 'string' && viaEvent.trim().length > 0) return viaEvent.trim();
  return null;
}

function resolveThreadTs(payload: SlackInboundPayload): string | null {
  const direct = payload.thread_ts;
  if (typeof direct === 'string' && direct.trim().length > 0) return direct.trim();
  const viaEvent = payload.event?.thread_ts;
  if (typeof viaEvent === 'string' && viaEvent.trim().length > 0) return viaEvent.trim();
  return null;
}

function resolveKindHint(payload: SlackInboundPayload): ChannelParseSurfaceInteractionInput['kindHint'] {
  if (payload.actions && payload.actions.length > 0) return 'callback';
  return 'text';
}

/**
 * Constant-time signature equality. Both values are HMAC-normalized to
 * fixed 32-byte digests first so `timingSafeEqual` never throws on length
 * mismatch and the comparison leaks neither length nor prefix timing.
 */
function constantTimeSignatureEquals(provided: string, expected: string): boolean {
  const providedDigest = createHmac('sha256', provided).update(SLACK_SIGNATURE_HMAC_CONTEXT).digest();
  const expectedDigest = createHmac('sha256', expected).update(SLACK_SIGNATURE_HMAC_CONTEXT).digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

/**
 * validateSlackWebhookSignature — standalone fail-closed Slack webhook
 * authenticator (official signing protocol).
 *
 * Verifies `X-Slack-Signature` (`v0=<hex HMAC-SHA256>`) computed over
 * `v0:<X-Slack-Request-Timestamp>:<body>` with the workspace signing
 * secret, using `timingSafeEqual`. Fail-closed contract:
 * - empty body                       → false
 * - empty / missing signing secret   → false
 * - missing signature header         → false
 * - missing / invalid timestamp      → false
 * - timestamp older than 5 minutes   → false (replay protection)
 * - forged signature                 → false (constant-time comparison)
 */
export function validateSlackWebhookSignature(
  headers: Headers,
  signingSecret: string,
  body: string,
): boolean {
  if (typeof body !== 'string' || body.length === 0) return false;
  if (typeof signingSecret !== 'string' || signingSecret.length === 0) return false;
  const provided = headers.get(SLACK_SIGNATURE_HEADER);
  if (!provided || provided.length === 0) return false;
  const timestampRaw = headers.get(SLACK_REQUEST_TIMESTAMP_HEADER);
  if (!timestampRaw || timestampRaw.trim().length === 0) return false;
  const timestampSeconds = Number(timestampRaw);
  if (!Number.isFinite(timestampSeconds)) return false;
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestampSeconds) > SLACK_SIGNATURE_REPLAY_WINDOW_SECONDS) return false;
  const basestring = `${SLACK_SIGNATURE_VERSION}:${timestampRaw}:${body}`;
  const expected =
    `${SLACK_SIGNATURE_VERSION}=`
    + createHmac('sha256', signingSecret).update(basestring).digest('hex');
  return constantTimeSignatureEquals(provided, expected);
}

/**
 * SlackChannel — canonical Slack transport for the Zavorth channel mesh.
 *
 * Responsibilities (and nothing else):
 * - declare capabilities for the core to plan around,
 * - gate inbound interactions through the action barrier (fail-closed),
 * - normalize inbound payloads into canonical semantic interaction events,
 * - deliver outbound responses through the injected transport (core owns pacing).
 */
export class SlackChannel {
  /** Declarative capability manifest consumed by the core (never enforced here). */
  public readonly capabilities: ChannelCapabilities = {
    pacing: {
      streamMode: 'draft',
      minEditIntervalMs: SLACK_MIN_EDIT_INTERVAL_MS,
    },
    text: {
      maxMessageLength: SLACK_MESSAGE_MAX_LENGTH,
      supportsMarkdown: true,
    },
    media: {
      supportedTypes: ['image', 'audio', 'video', 'document'],
      maxPayloadBytes: SLACK_MAX_PAYLOAD_BYTES,
    },
    interaction: {
      supportsButtons: true,
      supportsReactions: true,
      supportsThreads: true,
    },
    rich: {
      supportsBlocks: true,
      supportsEmbeds: false,
    },
  };

  public readonly channelId = SLACK_CHANNEL_ID;
  public readonly surface = SLACK_SURFACE;

  private readonly config: SlackChannelConfig;
  private readonly deps: SlackChannelDeps;
  private readonly allowedUserIds: readonly string[] | null;
  private started = false;

  constructor(config: SlackChannelConfig, deps: SlackChannelDeps) {
    if (!config || typeof config.botToken !== 'string' || config.botToken.trim().length === 0) {
      throw new Error('SlackChannel requires a botToken.');
    }
    this.config = config;
    this.deps = deps;
    const allowlist = (config.allowedUserIds ?? []).map((id) => String(id).trim()).filter((id) => id.length > 0);
    this.allowedUserIds = allowlist.length > 0 ? allowlist : null;
  }

  /**
   * Lifecycle start. The Slack transport (Web API / Socket Mode) is injected
   * and owned by the composition root, so starting the channel is the
   * canonical lifecycle gate: after start() the channel reports itself as
   * the active Slack channel.
   */
  public async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
  }

  /** Stops the channel lifecycle (the injected transport outlives callers' choice). */
  public async stop(): Promise<void> {
    this.started = false;
  }

  /** Whether start() has completed successfully. */
  public isStarted(): boolean {
    return this.started;
  }

  /**
   * Ingests a raw Slack inbound payload (Events API event, slash command or
   * Block Kit interactivity). Fail-closed: returns `null` unless the channel
   * resolves, the actor is authorized, the action barrier admits the ingress
   * action, and the interaction normalizes into a semantic event. The
   * admission is always released once normalization ends.
   */
  public async ingest(payload: unknown): Promise<ChannelSemanticInteractionEvent | null> {
    const narrow = narrowInboundPayload(payload);
    const channelId = resolveChannelId(narrow);
    if (!channelId) return null;
    if (!this.isAuthorized(payload)) return null;
    const raw = resolveRawInteraction(narrow);
    if (!raw) return null;
    const sessionId = this.resolveSessionId(payload);
    const admission = await this.deps.barrier.admit(sessionId, SLACK_INGRESS_ACTION);
    if (!admission) return null;
    try {
      const userId = resolveUserId(narrow);
      const event = this.deps.surfaceOps.parseSurfaceInteraction({
        surface: SLACK_SURFACE,
        raw,
        kindHint: resolveKindHint(narrow),
        actorId: userId || null,
        sessionId,
        metadata: {
          platform: SLACK_CHANNEL_ID,
          channelId,
          userId,
          messageId: resolveMessageId(narrow),
          threadTs: resolveThreadTs(narrow),
          command: typeof narrow.command === 'string' ? narrow.command : null,
          actionId: narrow.actions?.[0]?.action_id ?? null,
        },
      });
      return event;
    } finally {
      admission.release();
    }
  }

  /**
   * Delivers a canonical agent response to a Slack channel id. The text is
   * split into transport-sized chunks (the core manages pacing BETWEEN
   * sends — this method never sleeps). Slack mrkdwn degrades gracefully, so
   * no plaintext fallback is required.
   */
  public async sendResponse(channelId: string, response: CanonicalAgentResponse): Promise<void> {
    if (!channelId || typeof channelId !== 'string') {
      throw new Error('SlackChannel.sendResponse requires a channelId.');
    }
    const text = response?.text;
    if (typeof text !== 'string' || text.trim().length === 0) return;
    const chunks = this.splitIntoChunks(text, this.capabilities.text.maxMessageLength);
    for (const chunk of chunks) {
      await this.deps.transport.sendMessage(channelId, chunk);
    }
  }

  /**
   * Converts a runtime event into channel progress by enriching the payload
   * with the channel identity and forwarding it through the runtime event
   * bus. Never throws: progress conversion must not break the channel flow.
   */
  public emitRuntimeEvent(type: string, payload: Record<string, unknown>): void {
    const bus = this.deps.runtimeEventBus;
    if (!bus) return;
    const enriched: Record<string, unknown> = {
      ...payload,
      channel: SLACK_CHANNEL_ID,
      surface: SLACK_SURFACE,
    };
    const result = bus.emit(type, enriched);
    if (result instanceof Promise) {
      result.catch(() => undefined);
    }
  }

  /**
   * Splits text into chunks of at most `maxSize` characters (default 40000,
   * Slack's documented per-message text ceiling). Deterministic slicing:
   * the chunks concatenated in order always reproduce the original text.
   */
  public splitIntoChunks(text: string, maxSize: number = SLACK_MESSAGE_MAX_LENGTH): string[] {
    if (typeof text !== 'string' || text.length === 0) return [];
    const limit = typeof maxSize === 'number' && Number.isFinite(maxSize) && maxSize > 0
      ? Math.floor(maxSize)
      : SLACK_MESSAGE_MAX_LENGTH;
    if (text.length <= limit) return [text];
    const chunks: string[] = [];
    for (let offset = 0; offset < text.length; offset += limit) {
      chunks.push(text.slice(offset, offset + limit));
    }
    return chunks;
  }

  /**
   * Allowlist gate. When no allowlist is configured the channel is open;
   * when one is configured, only listed Slack user ids pass — a payload
   * without a resolvable user id is rejected (fail-closed).
   */
  public isAuthorized(payload: unknown): boolean {
    if (this.allowedUserIds === null) return true;
    const userId = resolveUserId(narrowInboundPayload(payload));
    if (!userId) return false;
    return isOwnerIdentity(userId, this.allowedUserIds);
  }

  /** Resolves the canonical session id for a payload: `slack:${channelId}`. */
  public resolveSessionId(payload: unknown): string {
    const channelId = resolveChannelId(narrowInboundPayload(payload));
    return `${SLACK_CHANNEL_ID}:${channelId}`;
  }

  /**
   * Validates an inbound Slack webhook request against the configured
   * signing secret. Fail-closed when webhook security is not configured.
   */
  public validateWebhookRequest(headers: Headers, body: string): boolean {
    const secret = this.config.signingSecret;
    if (!secret) return false;
    return validateSlackWebhookSignature(headers, secret, body);
  }
}
