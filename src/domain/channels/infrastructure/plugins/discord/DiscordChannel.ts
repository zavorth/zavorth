/**
 * DiscordChannel — canonical Discord channel transport (Phase C4.3).
 *
 * Mirrors the TelegramChannel / SlackChannel gold standard exactly:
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
 * - Discord HTTP is never performed here: a DiscordTransportApi is injected
 *   (composition root / tests provide the binding).
 */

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
export const DISCORD_CHANNEL_ID = 'discord';
export const DISCORD_SURFACE = 'discord';

/** Discord documented per-message content ceiling (chat.postMessage). */
export const DISCORD_MESSAGE_MAX_LENGTH = 2000;

/**
 * Central pacing floor consumed by the core's edit scheduler. The channel
 * declares the value; it never enforces it (anti-ban pacing is core-owned).
 */
export const DISCORD_MIN_EDIT_INTERVAL_MS = 1250;

/** Discord file upload ceiling for a single media payload (25 MB). */
export const DISCORD_MAX_PAYLOAD_BYTES = 25 * 1024 * 1024;

/**
 * Declarative capability manifest. The core reads this to plan pacing,
 * chunking, markdown rendering, embed affordances and rich layout; the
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
    /** Discord markdown. */
    readonly supportsMarkdown: boolean;
  };
  readonly media: {
    readonly supportedTypes: readonly string[];
    readonly maxPayloadBytes: number;
  };
  readonly interaction: {
    /** Message components (buttons / select menus). */
    readonly supportsButtons: boolean;
    readonly supportsReactions: boolean;
    readonly supportsThreads: boolean;
  };
  readonly rich: {
    /** Rich embeds. */
    readonly supportsEmbeds: boolean;
    /** Action rows / modals / interactive components. */
    readonly supportsComponents: boolean;
  };
}

/** Channel configuration (credentials + inbound allowlist). */
export type DiscordChannelConfig = {
  readonly botToken: string;
  readonly allowedUserIds?: readonly string[];
};

/** Options accepted by the transport when sending or updating a message. */
export interface DiscordSendMessageOptions {
  /** Thread id — set to reply inside an existing thread. */
  readonly threadId?: string | null;
  /** Discord reply — mention-reply to a specific message id. */
  readonly replyToMessageId?: string | null;
}

/** Receipt returned by the transport after a successful send. */
export interface DiscordSentMessage {
  readonly messageId: string;
  readonly threadId?: string | null;
}

/** Input for a media upload through the transport. */
export interface DiscordUploadFileInput {
  readonly channelId: string;
  readonly data: Buffer | Uint8Array;
  readonly fileName?: string | null;
  readonly threadId?: string | null;
}

/** Receipt returned by the transport after a successful upload. */
export interface DiscordUploadedFile {
  readonly fileId: string;
}

/**
 * Minimal transport surface the channel needs from Discord (HTTP / Web API
 * boundary). Injected by the composition root or tests; the channel never
 * performs HTTP directly.
 */
export interface DiscordTransportApi {
  sendMessage(channelId: string, text: string, options?: DiscordSendMessageOptions): Promise<DiscordSentMessage>;
  updateMessage(
    channelId: string,
    messageId: string,
    text: string,
    options?: DiscordSendMessageOptions,
  ): Promise<void>;
  uploadFile(input: DiscordUploadFileInput): Promise<DiscordUploadedFile>;
}

/** Dependencies injected into the channel (all core-owned). */
export interface DiscordChannelDeps {
  /** Canonical surface operations port (inbound normalization). */
  readonly surfaceOps: ChannelSurfaceOpsPort;
  /** Central channel runtime binding (canonical dispatch / reply spine). */
  readonly centralRuntime: CentralChannelRuntimeContract;
  /** Action barrier gating agent-side ingress actions. */
  readonly barrier: AgentActionBarrier;
  /** Runtime event bus (shared ChannelRuntimeEventBusPort). */
  readonly runtimeEventBus: ChannelRuntimeEventBusPort;
  /** Discord HTTP transport (never performed by the channel itself). */
  readonly transport: DiscordTransportApi;
}

/** Ingress action descriptor registered with the action barrier. */
const DISCORD_INGRESS_ACTION = {
  toolName: 'discord_ingress',
  surface: DISCORD_SURFACE,
} as const;

/**
 * Structural projection of a Discord inbound payload: a Gateway message
 * event, a slash command payload, or a message-component interaction. The
 * channel narrows `payload: unknown` onto this shape and never depends on
 * discord.js runtime objects.
 */
type DiscordInboundPayload = {
  readonly channel_id?: string;
  readonly channel?: string | { readonly id?: string } | null;
  readonly guild_id?: string;
  readonly id?: string;
  readonly content?: string;
  readonly author?: { readonly id?: string } | null;
  readonly user?: { readonly id?: string } | null;
  readonly member?: { readonly id?: string } | null;
  readonly data?: {
    readonly custom_id?: string;
    readonly values?: readonly string[] | null;
  } | null;
  readonly custom_id?: string;
  readonly values?: readonly string[] | null;
  readonly message?: {
    readonly id?: string;
    readonly content?: string;
  } | null;
};

function narrowInboundPayload(payload: unknown): DiscordInboundPayload {
  if (!payload || typeof payload !== 'object') return {};
  return payload as DiscordInboundPayload;
}

function resolveString(value: string | { readonly id?: string } | null | undefined): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && typeof value.id === 'string') return value.id.trim();
  return '';
}

function resolveChannelId(payload: DiscordInboundPayload): string {
  const direct = resolveString(payload.channel_id) || resolveString(payload.channel);
  if (direct) return direct;
  return '';
}

function resolveUserId(payload: DiscordInboundPayload): string {
  const viaAuthor = resolveString(payload.author);
  if (viaAuthor) return viaAuthor;
  const viaUser = resolveString(payload.user);
  if (viaUser) return viaUser;
  return resolveString(payload.member);
}

function resolveRawInteraction(payload: DiscordInboundPayload): string {
  // Message-component interactions carry the component id (and, for select
  // menus, the chosen values) under `data`; the raw interaction keeps the
  // prefix the surface parser expects.
  const viaData = payload.data;
  if (viaData && typeof viaData.custom_id === 'string' && viaData.custom_id.trim().length > 0) {
    const customId = viaData.custom_id.trim();
    const values = Array.isArray(viaData.values) && viaData.values.length > 0
      ? viaData.values.map((value) => String(value).trim()).filter((value) => value.length > 0)
      : [];
    return values.length > 0 ? `${customId} ${values.join(' ')}`.trim() : customId;
  }
  const directCustomId = typeof payload.custom_id === 'string' ? payload.custom_id.trim() : '';
  if (directCustomId.length > 0) {
    const values = Array.isArray(payload.values) && payload.values.length > 0
      ? payload.values.map((value) => String(value).trim()).filter((value) => value.length > 0)
      : [];
    return values.length > 0 ? `${directCustomId} ${values.join(' ')}`.trim() : directCustomId;
  }
  const content = payload.content;
  if (typeof content === 'string' && content.trim().length > 0) return content.trim();
  const viaMessage = payload.message?.content;
  if (typeof viaMessage === 'string' && viaMessage.trim().length > 0) return viaMessage.trim();
  return '';
}

function resolveMessageId(payload: DiscordInboundPayload): string | null {
  const direct = payload.id;
  if (typeof direct === 'string' && direct.trim().length > 0) return direct.trim();
  const viaMessage = payload.message?.id;
  if (typeof viaMessage === 'string' && viaMessage.trim().length > 0) return viaMessage.trim();
  return null;
}

function resolveKindHint(payload: DiscordInboundPayload): ChannelParseSurfaceInteractionInput['kindHint'] {
  const hasInteraction = Boolean(
    (payload.data && typeof payload.data.custom_id === 'string')
    || (typeof payload.custom_id === 'string' && payload.custom_id.length > 0),
  );
  return hasInteraction ? 'callback' : 'text';
}

/**
 * DiscordChannel — canonical Discord transport for the Zavorth channel mesh.
 *
 * Responsibilities (and nothing else):
 * - declare capabilities for the core to plan around,
 * - gate inbound interactions through the action barrier (fail-closed),
 * - normalize inbound payloads into canonical semantic interaction events,
 * - deliver outbound responses through the injected transport (core owns pacing).
 */
export class DiscordChannel {
  /** Declarative capability manifest consumed by the core (never enforced here). */
  public readonly capabilities: ChannelCapabilities = {
    pacing: {
      streamMode: 'draft',
      minEditIntervalMs: DISCORD_MIN_EDIT_INTERVAL_MS,
    },
    text: {
      maxMessageLength: DISCORD_MESSAGE_MAX_LENGTH,
      supportsMarkdown: true,
    },
    media: {
      supportedTypes: ['image', 'audio', 'video', 'document'],
      maxPayloadBytes: DISCORD_MAX_PAYLOAD_BYTES,
    },
    interaction: {
      supportsButtons: true,
      supportsReactions: true,
      supportsThreads: true,
    },
    rich: {
      supportsEmbeds: true,
      supportsComponents: true,
    },
  };

  public readonly channelId = DISCORD_CHANNEL_ID;
  public readonly surface = DISCORD_SURFACE;

  private readonly config: DiscordChannelConfig;
  private readonly deps: DiscordChannelDeps;
  private readonly allowedUserIds: readonly string[] | null;
  private started = false;

  constructor(config: DiscordChannelConfig, deps: DiscordChannelDeps) {
    if (!config || typeof config.botToken !== 'string' || config.botToken.trim().length === 0) {
      throw new Error('DiscordChannel requires a botToken.');
    }
    this.config = config;
    this.deps = deps;
    const allowlist = (config.allowedUserIds ?? []).map((id) => String(id).trim()).filter((id) => id.length > 0);
    this.allowedUserIds = allowlist.length > 0 ? allowlist : null;
  }

  /**
   * Lifecycle start. The Discord transport (Web API / Gateway client) is
   * injected and owned by the composition root, so starting the channel is
   * the canonical lifecycle gate: after start() the channel reports itself
   * as the active Discord channel.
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
   * Ingests a raw Discord inbound payload (Gateway message event, slash
   * command or message-component interaction). Fail-closed: returns `null`
   * unless the channel resolves, the actor is authorized, the action barrier
   * admits the ingress action, and the interaction normalizes into a
   * semantic event. The admission is always released once normalization ends.
   */
  public async ingest(payload: unknown): Promise<ChannelSemanticInteractionEvent | null> {
    const narrow = narrowInboundPayload(payload);
    const channelId = resolveChannelId(narrow);
    if (!channelId) return null;
    if (!this.isAuthorized(payload)) return null;
    const raw = resolveRawInteraction(narrow);
    if (!raw) return null;
    const sessionId = this.resolveSessionId(payload);
    const admission = await this.deps.barrier.admit(sessionId, DISCORD_INGRESS_ACTION);
    if (!admission) return null;
    try {
      const userId = resolveUserId(narrow);
      const event = this.deps.surfaceOps.parseSurfaceInteraction({
        surface: DISCORD_SURFACE,
        raw,
        kindHint: resolveKindHint(narrow),
        actorId: userId || null,
        sessionId,
        metadata: {
          platform: DISCORD_CHANNEL_ID,
          channelId,
          userId,
          messageId: resolveMessageId(narrow),
          guildId: typeof narrow.guild_id === 'string' ? narrow.guild_id : null,
          interactionId: typeof narrow.id === 'string' && resolveKindHint(narrow) === 'callback'
            ? narrow.id
            : null,
        },
      });
      return event;
    } finally {
      admission.release();
    }
  }

  /**
   * Delivers a canonical agent response to a Discord channel id. The text is
   * split into transport-sized chunks (the core manages pacing BETWEEN
   * sends — this method never sleeps). Discord markdown degrades gracefully,
   * so no plaintext fallback is required.
   */
  public async sendResponse(channelId: string, response: CanonicalAgentResponse): Promise<void> {
    if (!channelId || typeof channelId !== 'string') {
      throw new Error('DiscordChannel.sendResponse requires a channelId.');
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
      channel: DISCORD_CHANNEL_ID,
      surface: DISCORD_SURFACE,
    };
    const result = bus.emit(type, enriched);
    if (result instanceof Promise) {
      result.catch(() => undefined);
    }
  }

  /**
   * Splits text into chunks of at most `maxSize` characters (default 2000,
   * Discord's documented per-message content ceiling). Deterministic
   * slicing: the chunks concatenated in order always reproduce the original
   * text exactly.
   */
  public splitIntoChunks(text: string, maxSize: number = DISCORD_MESSAGE_MAX_LENGTH): string[] {
    if (typeof text !== 'string' || text.length === 0) return [];
    const limit = typeof maxSize === 'number' && Number.isFinite(maxSize) && maxSize > 0
      ? Math.floor(maxSize)
      : DISCORD_MESSAGE_MAX_LENGTH;
    if (text.length <= limit) return [text];
    const chunks: string[] = [];
    for (let offset = 0; offset < text.length; offset += limit) {
      chunks.push(text.slice(offset, offset + limit));
    }
    return chunks;
  }

  /**
   * Allowlist gate. When no allowlist is configured the channel is open;
   * when one is configured, only listed Discord user ids pass — a payload
   * without a resolvable user id is rejected (fail-closed).
   */
  public isAuthorized(payload: unknown): boolean {
    if (this.allowedUserIds === null) return true;
    const userId = resolveUserId(narrowInboundPayload(payload));
    if (!userId) return false;
    return isOwnerIdentity(userId, this.allowedUserIds);
  }

  /** Resolves the canonical session id for a payload: `discord:${channelId}`. */
  public resolveSessionId(payload: unknown): string {
    const channelId = resolveChannelId(narrowInboundPayload(payload));
    return `${DISCORD_CHANNEL_ID}:${channelId}`;
  }
}
