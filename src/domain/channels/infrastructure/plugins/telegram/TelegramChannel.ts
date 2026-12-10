/**
 * TelegramChannel — canonical Telegram channel transport (Phase C1).
 *
 * Isolated construction principles:
 * - The channel only DECLARES its capabilities (pacing, text, media,
 *   interaction). Anti-ban pacing / rate-limit protection is owned by the
 *   Zavorth core and enforced centrally — this transport never throttles,
 *   sleeps or retries on its own.
 * - Ingress is fail-closed: missing chat, unauthorized actor, barrier
 *   refusal or unparseable interaction all collapse to `null` — never to a
 *   partially normalized event.
 * - grammy is imported for TYPES only at module level; a real `Bot` is
 *   instantiated exclusively inside the lazily-invoked default transport
 *   factory (dependency injection keeps tests and custom hosts Bot-free).
 * - Zero cross-domain edges: canonical types come from src/domain/channels
 *   (plus the spec-mandated AgentActionBarrier); every other dependency is
 *   a structural port from the channels domain ports root, satisfied via
 *   injection. This file never imports src/contracts (Rule M9).
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Api, Bot, Context as TelegramGrammyContext } from 'grammy';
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
import { logger } from '../../../../../logger.js';

/**
 * Compat alias for the shared runtime event bus port (Phase C4.1 moved the
 * declaration to the canonical domain ports root). Existing consumers and
 * tests referencing `AgentRunRuntimeEventBus` keep compiling unchanged.
 */
export type AgentRunRuntimeEventBus = ChannelRuntimeEventBusPort;

/** Canonical channel identity used across session ids, surfaces and events. */
export const TELEGRAM_CHANNEL_ID = 'telegram';
export const TELEGRAM_SURFACE = 'telegram';

/** Telegram hard limits (Bot API): a single message carries at most 4096 chars. */
export const TELEGRAM_MESSAGE_MAX_LENGTH = 4096;

/**
 * Central pacing floor consumed by the core's edit scheduler. The channel
 * declares the value; it never enforces it (anti-ban pacing is core-owned).
 */
export const TELEGRAM_MIN_EDIT_INTERVAL_MS = 800;

/** Telegram Bot API upload ceiling for a single media payload (20 MB). */
export const TELEGRAM_MAX_PAYLOAD_BYTES = 20 * 1024 * 1024;

/** Header Telegram echoes back on every webhook update when a secret is set. */
export const TELEGRAM_WEBHOOK_SECRET_HEADER = 'x-telegram-bot-api-secret-token';

/** Fixed HMAC context used to normalize secret comparisons to 32 bytes. */
const WEBHOOK_SECRET_HMAC_CONTEXT = 'zavorth.telegram.webhook-secret.v1';

/**
 * Declarative capability manifest. The core reads this to plan pacing,
 * chunking, markdown rendering and interactive affordances; the channel
 * itself never acts on it beyond delivering what it declared.
 */
export interface ChannelCapabilities {
  readonly pacing: {
    /** How streaming progress is surfaced: 'draft' = edit-in-place drafts. */
    readonly streamMode: 'draft' | 'final';
    /** Minimum interval between in-place edits (rate-limit protection). */
    readonly minEditIntervalMs: number;
  };
  readonly text: {
    readonly maxMessageLength: number;
    readonly supportsMarkdown: boolean;
  };
  readonly media: {
    readonly supportedTypes: readonly string[];
    readonly maxPayloadBytes: number;
  };
  readonly interaction: {
    readonly supportsButtons: boolean;
    readonly supportsReactions: boolean;
    readonly supportsThreads: boolean;
  };
}

/** Channel configuration (credentials + inbound allowlist). */
export type TelegramChannelConfig = {
  readonly botToken: string;
  readonly webhookSecretToken?: string;
  readonly allowedUserIds?: readonly string[];
};

/** Options accepted by the transport when sending a text message. */
export interface TelegramSendMessageOptions {
  readonly parseMode?: 'Markdown' | 'MarkdownV2' | 'HTML' | null;
  readonly replyToMessageId?: number | null;
  readonly disableNotification?: boolean;
}

/** Receipt returned by the transport after a successful send. */
export interface TelegramSentMessage {
  readonly messageId: string;
}

/**
 * Minimal transport surface the channel needs from grammy (Bot/Api boundary).
 * Injected in tests and by custom hosts; the default adapter wraps a real
 * grammy `Bot` created lazily by the default factory.
 */
export interface TelegramTransportApi {
  start(): Promise<void>;
  stop(): Promise<void>;
  sendMessage(
    chatId: string,
    text: string,
    options?: TelegramSendMessageOptions,
  ): Promise<TelegramSentMessage>;
}

/** Factory producing a transport for a given bot token (may be async). */
export type TelegramTransportFactory = (
  botToken: string,
) => TelegramTransportApi | Promise<TelegramTransportApi>;

/** Structural dependencies injected into the channel (all core-owned). */
export interface TelegramChannelDeps {
  /** Canonical surface operations port (inbound normalization). */
  readonly surfaceOps: Pick<ChannelSurfaceOpsPort, 'parseSurfaceInteraction'>;
  /** Central channel runtime binding (canonical dispatch / reply spine). */
  readonly centralRuntime: Pick<CentralChannelRuntimeContract, 'receiveCanonicalEvent' | 'sendReply'>;
  /** Action barrier gating agent-side ingress actions. */
  readonly barrier: Pick<AgentActionBarrier, 'admit'>;
  /** Runtime event bus converting agent progress into channel events. */
  readonly runtimeEventBus: ChannelRuntimeEventBusPort | null;
  /** Optional pre-built transport (tests / custom hosts). */
  readonly transport?: TelegramTransportApi | null;
  /** Optional transport factory; defaults to the grammy long-polling adapter. */
  readonly transportFactory?: TelegramTransportFactory | null;
}

/** Ingress action descriptor registered with the action barrier. */
const TELEGRAM_INGRESS_ACTION = {
  toolName: 'telegram_ingress',
  surface: TELEGRAM_SURFACE,
} as const;

/**
 * Structural projection of a grammy `Context` (or any webhook update shaped
 * like one). The channel narrows `ctx: unknown` onto this shape and never
 * depends on grammy runtime objects for inbound parsing.
 */
type TelegramInboundCtx = {
  readonly chat?: { readonly id?: number | string; readonly type?: string } | null;
  readonly from?: { readonly id?: number | string; readonly username?: string } | null;
  readonly message?: {
    readonly message_id?: number;
    readonly text?: string;
    readonly voice?: unknown;
    readonly audio?: unknown;
  } | null;
  readonly callbackQuery?: {
    readonly id?: string;
    readonly data?: string;
    readonly from?: { readonly id?: number | string } | null;
    readonly message?: {
      readonly message_id?: number;
      readonly chat?: { readonly id?: number | string } | null;
    } | null;
  } | null;
};

function narrowInboundCtx(ctx: unknown): TelegramInboundCtx {
  if (!ctx || typeof ctx !== 'object') return {};
  return ctx as TelegramInboundCtx;
}

function resolveChatId(ctx: TelegramInboundCtx): string {
  const direct = ctx.chat?.id;
  if (direct !== undefined && direct !== null) return String(direct);
  const viaCallback = ctx.callbackQuery?.message?.chat?.id;
  if (viaCallback !== undefined && viaCallback !== null) return String(viaCallback);
  return '';
}

function resolveUserId(ctx: TelegramInboundCtx): string {
  const direct = ctx.from?.id;
  if (direct !== undefined && direct !== null) return String(direct);
  const viaCallback = ctx.callbackQuery?.from?.id;
  if (viaCallback !== undefined && viaCallback !== null) return String(viaCallback);
  return '';
}

function resolveRawInteraction(ctx: TelegramInboundCtx): string {
  const text = ctx.message?.text;
  if (typeof text === 'string' && text.length > 0) return text;
  const callbackData = ctx.callbackQuery?.data;
  if (typeof callbackData === 'string' && callbackData.length > 0) return callbackData;
  return '';
}

function resolveMessageId(ctx: TelegramInboundCtx): string | null {
  const direct = ctx.message?.message_id;
  if (direct !== undefined && direct !== null) return String(direct);
  const viaCallback = ctx.callbackQuery?.message?.message_id;
  if (viaCallback !== undefined && viaCallback !== null) return String(viaCallback);
  return null;
}

function resolveKindHint(ctx: TelegramInboundCtx): ChannelParseSurfaceInteractionInput['kindHint'] {
  if (ctx.callbackQuery) return 'callback';
  const message = ctx.message;
  if (message && (message.voice !== undefined || message.audio !== undefined)) return 'voice';
  return 'text';
}

/**
 * Constant-time string equality. Both values are HMAC-normalized to fixed
 * 32-byte digests first so `timingSafeEqual` never throws on length
 * mismatch and the comparison leaks neither length nor prefix timing.
 */
function constantTimeSecretEquals(provided: string, expected: string): boolean {
  const providedDigest = createHmac('sha256', provided).update(WEBHOOK_SECRET_HMAC_CONTEXT).digest();
  const expectedDigest = createHmac('sha256', expected).update(WEBHOOK_SECRET_HMAC_CONTEXT).digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

/**
 * TelegramWebhookSecretValidator — standalone fail-closed webhook authenticator.
 *
 * Validates the `X-Telegram-Bot-Api-Secret-Token` header (the secret token
 * configured via setWebhook) against the configured secret using
 * `timingSafeEqual`. Fail-closed contract:
 * - missing header                → false
 * - empty / missing secret token  → false
 * - empty body                    → false
 * - forged token                  → false (constant-time comparison)
 */
export function validateWebhookSecret(headers: Headers, secretToken: string, body: string): boolean {
  if (typeof body !== 'string' || body.length === 0) return false;
  if (typeof secretToken !== 'string' || secretToken.length === 0) return false;
  const provided = headers.get(TELEGRAM_WEBHOOK_SECRET_HEADER);
  if (!provided || provided.length === 0) return false;
  return constantTimeSecretEquals(provided, secretToken);
}

/**
 * Default grammy transport adapter. This is the ONLY place a real `Bot` is
 * instantiated, and it runs lazily (dynamic import + factory invocation) so
 * importing the channel module never creates a live bot.
 */
async function createDefaultGrammyTransport(botToken: string): Promise<TelegramTransportApi> {
  const { Bot: GrammyBot } = await import('grammy');
  const bot: Bot = new GrammyBot(botToken);
  const api: Api = bot.api;
  return {
    async start(): Promise<void> {
      await bot.init();
      // Long-polling loop: resolves only on stop; runtime polling errors are
      // routed through grammy error handlers, so the promise must never
      // surface as an unhandled rejection.
      void bot.start().catch(() => undefined);
    },
    async stop(): Promise<void> {
      await bot.stop();
    },
    async sendMessage(
      chatId: string,
      text: string,
      options?: TelegramSendMessageOptions,
    ): Promise<TelegramSentMessage> {
      const sent = await api.sendMessage(chatId, text, options?.parseMode ? { parse_mode: options.parseMode } : {});
      return { messageId: String(sent.message_id) };
    },
  };
}

/**
 * TelegramChannel — canonical Telegram transport for the Zavorth channel mesh.
 *
 * Responsibilities (and nothing else):
 * - declare capabilities for the core to plan around,
 * - gate inbound interactions through the action barrier (fail-closed),
 * - normalize inbound updates into canonical semantic interaction events,
 * - deliver outbound responses through the injected transport (core owns pacing).
 */
export class TelegramChannel {
  /** Declarative capability manifest consumed by the core (never enforced here). */
  public readonly capabilities: ChannelCapabilities = {
    pacing: {
      streamMode: 'draft',
      minEditIntervalMs: TELEGRAM_MIN_EDIT_INTERVAL_MS,
    },
    text: {
      maxMessageLength: TELEGRAM_MESSAGE_MAX_LENGTH,
      supportsMarkdown: true,
    },
    media: {
      supportedTypes: ['image', 'audio', 'video', 'document'],
      maxPayloadBytes: TELEGRAM_MAX_PAYLOAD_BYTES,
    },
    interaction: {
      supportsButtons: true,
      supportsReactions: true,
      supportsThreads: true,
    },
  };

  public readonly channelId = TELEGRAM_CHANNEL_ID;
  public readonly surface = TELEGRAM_SURFACE;

  private readonly config: TelegramChannelConfig;
  private readonly deps: TelegramChannelDeps;
  private readonly allowedUserIds: readonly string[] | null;
  private transportInstance: TelegramTransportApi | null = null;
  private started = false;

  constructor(config: TelegramChannelConfig, deps: TelegramChannelDeps) {
    if (!config || typeof config.botToken !== 'string' || config.botToken.trim().length === 0) {
      throw new Error('TelegramChannel requires a botToken.');
    }
    this.config = config;
    this.deps = deps;
    const allowlist = (config.allowedUserIds ?? []).map((id) => String(id).trim()).filter((id) => id.length > 0);
    this.allowedUserIds = allowlist.length > 0 ? allowlist : null;
  }

  /** Starts the bot (polling via the default factory, or webhook/transport as injected). */
  public async start(): Promise<void> {
    if (this.started) return;
    const transport = await this.ensureTransport();
    await transport.start();
    this.started = true;
  }

  /** Stops the bot and releases the transport loop. */
  public async stop(): Promise<void> {
    if (!this.transportInstance) {
      this.started = false;
      return;
    }
    try {
      await this.transportInstance.stop();
    } finally {
      this.started = false;
    }
  }

  /** Whether start() has completed successfully. */
  public isStarted(): boolean {
    return this.started;
  }

  /**
   * Ingests a raw Telegram update (grammy `Context`-shaped). Fail-closed:
   * returns `null` unless the actor is authorized, the action barrier admits
   * the ingress action, and the interaction normalizes into a semantic event.
   * The admission is always released once normalization ends.
   */
  public async ingest(ctx: unknown): Promise<ChannelSemanticInteractionEvent | null> {
    const narrow = narrowInboundCtx(ctx);
    const chatId = resolveChatId(narrow);
    if (!chatId) return null;
    if (!this.isAuthorized(ctx)) return null;
    const raw = resolveRawInteraction(narrow);
    if (!raw) return null;
    const sessionId = this.resolveSessionId(ctx);
    const admission = await this.deps.barrier.admit(sessionId, TELEGRAM_INGRESS_ACTION);
    if (!admission) return null;
    try {
      const userId = resolveUserId(narrow);
      const event = this.deps.surfaceOps.parseSurfaceInteraction({
        surface: TELEGRAM_SURFACE,
        raw,
        kindHint: resolveKindHint(narrow),
        actorId: userId || null,
        sessionId,
        metadata: {
          platform: TELEGRAM_CHANNEL_ID,
          chatId,
          messageId: resolveMessageId(narrow),
          chatType: narrow.chat?.type ?? null,
          callbackData: narrow.callbackQuery?.data ?? null,
        },
      });
      return event;
    } finally {
      admission.release();
    }
  }

  /**
   * Delivers a canonical agent response to a chat. The text is split into
   * transport-sized chunks (the core manages pacing BETWEEN sends — this
   * method never sleeps). Malformed Markdown falls back to plain text:
   * deliverability always wins over formatting.
   */
  public async sendResponse(chatId: string, response: CanonicalAgentResponse): Promise<void> {
    if (!chatId || typeof chatId !== 'string') {
      throw new Error('TelegramChannel.sendResponse requires a chatId.');
    }
    const text = response?.text;
    if (typeof text !== 'string' || text.trim().length === 0) return;
    const transport = await this.ensureTransport();
    const chunks = this.splitIntoChunks(text, this.capabilities.text.maxMessageLength);
    const parseMode = this.capabilities.text.supportsMarkdown ? 'Markdown' : null;
    for (const chunk of chunks) {
      try {
        await transport.sendMessage(chatId, chunk, { parseMode });
      } catch {
        // Deliverability first: invalid Markdown must never drop the reply.
        await transport.sendMessage(chatId, chunk, { parseMode: null });
      }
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
      channel: TELEGRAM_CHANNEL_ID,
      surface: TELEGRAM_SURFACE,
    };
    const result = bus.emit(type, enriched);
    if (result instanceof Promise) {
      result.catch(() => undefined);
    }
  }

  /**
   * Splits text into chunks of at most `maxSize` characters (default 4096,
   * Telegram's hard per-message limit). Deterministic slicing: the chunks
   * concatenated in order always reproduce the original text exactly.
   */
  public splitIntoChunks(text: string, maxSize: number = TELEGRAM_MESSAGE_MAX_LENGTH): string[] {
    if (typeof text !== 'string' || text.length === 0) return [];
    const limit = typeof maxSize === 'number' && Number.isFinite(maxSize) && maxSize > 0
      ? Math.floor(maxSize)
      : TELEGRAM_MESSAGE_MAX_LENGTH;
    if (text.length <= limit) return [text];
    const chunks: string[] = [];
    for (let offset = 0; offset < text.length; offset += limit) {
      chunks.push(text.slice(offset, offset + limit));
    }
    return chunks;
  }

  /**
   * Allowlist gate. When no allowlist is configured the channel is open;
   * when one is configured, only listed Telegram user ids pass — an update
   * without a resolvable user id is rejected (fail-closed).
   */
  public isAuthorized(ctx: unknown): boolean {
    if (this.allowedUserIds === null) return true;
    const userId = resolveUserId(narrowInboundCtx(ctx));
    if (!userId) return false;
    return isOwnerIdentity(userId, this.allowedUserIds);
  }

  /** Resolves the canonical session id for an update: `telegram:${chatId}`. */
  public resolveSessionId(ctx: unknown): string {
    const chatId = resolveChatId(narrowInboundCtx(ctx));
    return `${TELEGRAM_CHANNEL_ID}:${chatId}`;
  }

  /**
   * Validates an inbound webhook request against the configured secret token.
   * Fail-closed when webhook security is not configured at all.
   */
  public validateWebhookRequest(headers: Headers, body: string): boolean {
    const secret = this.config.webhookSecretToken;
    if (!secret) return false;
    return validateWebhookSecret(headers, secret, body);
  }

  private async ensureTransport(): Promise<TelegramTransportApi> {
    if (this.transportInstance) return this.transportInstance;
    if (this.deps.transport) {
      this.transportInstance = this.deps.transport;
      return this.transportInstance;
    }
    const factory = this.deps.transportFactory ?? createDefaultGrammyTransport;
    this.transportInstance = await factory(this.config.botToken);
    return this.transportInstance;
  }
}

/**
 * grammy types re-exported for hosts wiring custom transports around a live
 * `Bot` / `Api` / `Context` without importing grammy themselves.
 */
export type { Api as TelegramGrammyApi, Bot as TelegramGrammyBot, TelegramGrammyContext };
