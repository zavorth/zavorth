/**
 * WhatsAppChannel — canonical WhatsApp channel transport (Phase C4.5).
 *
 * Mirrors the TelegramChannel / SlackChannel / DiscordChannel gold standard:
 * - The channel only DECLARES its capabilities (pacing, text, media,
 *   interaction, rich). Anti-ban pacing / rate-limit protection is owned by
 *   the Zavorth core and enforced centrally — this transport never throttles,
 *   sleeps or retries on its own. WhatsApp Cloud API messages are IMMUTABLE
 *   after delivery, so streaming progress accumulates instead of editing
 *   drafts in place.
 * - Ingress is fail-closed: missing phone number, unauthorized actor,
 *   barrier refusal or unparseable interaction all collapse to `null` —
 *   never to a partially normalized event.
 * - Zero cross-domain edges: canonical types come from src/domain/channels
 *   (plus the spec-mandated AgentActionBarrier); the runtime event bus is
 *   the shared ChannelRuntimeEventBusPort. This file never imports
 *   src/contracts (Rule M9) and never imports the execution domain.
 * - WhatsApp HTTP is never performed here: a WhatsAppTransportApi is
 *   injected (composition root / tests provide the binding).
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
export const WHATSAPP_CHANNEL_ID = 'whatsapp';
export const WHATSAPP_SURFACE = 'whatsapp';

/** WhatsApp Cloud API documented per-message text ceiling (4096 chars). */
export const WHATSAPP_MESSAGE_MAX_LENGTH = 4096;

/**
 * Central pacing floor consumed by the core's scheduler. WhatsApp messages
 * are immutable after delivery (there are no in-place edits), so no edit
 * interval exists; the core accumulates streaming progress instead.
 */
export const WHATSAPP_MIN_EDIT_INTERVAL_MS = 0;

/** WhatsApp Cloud API upload ceiling for a single media payload (16 MB). */
export const WHATSAPP_MAX_PAYLOAD_BYTES = 16 * 1024 * 1024;

/**
 * Declarative capability manifest. The core reads this to plan pacing,
 * chunking, interactive affordances and rich layout; the channel itself
 * never acts on it beyond delivering what it declared.
 */
export interface ChannelCapabilities {
  readonly pacing: {
    /**
     * How streaming progress is surfaced: WhatsApp messages are immutable,
     * so progress 'accumulates' into a final send instead of editing a draft.
     */
    readonly streamMode: 'draft' | 'final' | 'accumulated';
    /** Minimum interval between in-place edits (none: messages are immutable). */
    readonly minEditIntervalMs: number;
  };
  readonly text: {
    readonly maxMessageLength: number;
    /** WhatsApp messages carry plain text (no markdown rendering). */
    readonly supportsMarkdown: boolean;
  };
  readonly media: {
    readonly supportedTypes: readonly string[];
    readonly maxPayloadBytes: number;
  };
  readonly interaction: {
    /** Interactive buttons / list replies. */
    readonly supportsButtons: boolean;
    readonly supportsReactions: boolean;
    readonly supportsThreads: boolean;
  };
  readonly rich: {
    readonly supportsEmbeds: boolean;
    /** Interactive messages (buttons / lists). */
    readonly supportsComponents: boolean;
  };
}

/** Channel configuration (credentials + inbound allowlist). */
export type WhatsAppChannelConfig = {
  readonly botToken: string;
  readonly allowedUserIds?: readonly string[];
};

/** Options accepted by the transport when sending a text message. */
export interface WhatsAppSendMessageOptions {
  /** Cloud API context message id — set to reply to a specific message. */
  readonly replyToMessageId?: string | null;
}

/** Receipt returned by the transport after a successful send. */
export interface WhatsAppSentMessage {
  readonly messageId: string;
}

/** Input for a media upload through the transport. */
export interface WhatsAppUploadFileInput {
  readonly phoneNumber: string;
  readonly data: Buffer | Uint8Array;
  readonly fileName?: string | null;
  readonly mimeType?: string | null;
  readonly caption?: string | null;
}

/** Receipt returned by the transport after a successful upload. */
export interface WhatsAppUploadedFile {
  readonly messageId: string;
}

/**
 * Minimal transport surface the channel needs from the WhatsApp Cloud API
 * boundary. Injected by the composition root or tests; the channel never
 * performs HTTP directly. There is NO updateMessage: WhatsApp messages are
 * immutable after delivery.
 */
export interface WhatsAppTransportApi {
  sendMessage(phoneNumber: string, text: string, options?: WhatsAppSendMessageOptions): Promise<WhatsAppSentMessage>;
  uploadFile(input: WhatsAppUploadFileInput): Promise<WhatsAppUploadedFile>;
}

/** Dependencies injected into the channel (all core-owned). */
export interface WhatsAppChannelDeps {
  /** Canonical surface operations port (inbound normalization). */
  readonly surfaceOps: ChannelSurfaceOpsPort;
  /** Central channel runtime binding (canonical dispatch / reply spine). */
  readonly centralRuntime: CentralChannelRuntimeContract;
  /** Action barrier gating agent-side ingress actions. */
  readonly barrier: AgentActionBarrier;
  /** Runtime event bus (shared ChannelRuntimeEventBusPort). */
  readonly runtimeEventBus: ChannelRuntimeEventBusPort;
  /** WhatsApp HTTP transport (never performed by the channel itself). */
  readonly transport: WhatsAppTransportApi;
}

/** Ingress action descriptor registered with the action barrier. */
const WHATSAPP_INGRESS_ACTION = {
  toolName: 'whatsapp_ingress',
  surface: WHATSAPP_SURFACE,
} as const;

/**
 * Structural projection of a WhatsApp Cloud API inbound webhook message. The
 * channel narrows `payload: unknown` onto this shape and never depends on
 * Meta SDK runtime objects.
 */
type WhatsAppInboundPayload = {
  readonly from?: string;
  readonly id?: string;
  readonly timestamp?: string;
  readonly type?: string;
  readonly text?: { readonly body?: string } | null;
  readonly button?: { readonly text?: string } | null;
  readonly interactive?: {
    readonly type?: string;
    readonly button_reply?: { readonly id?: string; readonly title?: string };
    readonly list_reply?: { readonly id?: string; readonly title?: string };
  } | null;
};

function narrowInboundPayload(payload: unknown): WhatsAppInboundPayload {
  if (!payload || typeof payload !== 'object') return {};
  return payload as WhatsAppInboundPayload;
}

/** Resolves the canonical actor phone number (`wa_id`) of the payload. */
function resolvePhoneNumber(payload: WhatsAppInboundPayload): string {
  const from = payload.from;
  if (typeof from === 'string') return from.trim();
  return '';
}

function resolveRawInteraction(payload: WhatsAppInboundPayload): string {
  const viaInteractive = payload.interactive;
  if (viaInteractive) {
    const reply = viaInteractive.button_reply ?? viaInteractive.list_reply ?? null;
    if (reply) {
      const id = typeof reply.id === 'string' ? reply.id.trim() : '';
      const title = typeof reply.title === 'string' ? reply.title.trim() : '';
      if (id || title) return `${id} ${title}`.trim();
    }
  }
  const viaButton = payload.button?.text;
  if (typeof viaButton === 'string' && viaButton.trim().length > 0) return viaButton.trim();
  const viaText = payload.text?.body;
  if (typeof viaText === 'string' && viaText.trim().length > 0) return viaText.trim();
  return '';
}

function resolveMessageId(payload: WhatsAppInboundPayload): string | null {
  const id = payload.id;
  if (typeof id === 'string' && id.trim().length > 0) return id.trim();
  return null;
}

function resolveKindHint(payload: WhatsAppInboundPayload): ChannelParseSurfaceInteractionInput['kindHint'] {
  if (payload.interactive || payload.button) return 'callback';
  return 'text';
}

/**
 * WhatsAppChannel — canonical WhatsApp transport for the Zavorth channel mesh.
 *
 * Responsibilities (and nothing else):
 * - declare capabilities for the core to plan around,
 * - gate inbound interactions through the action barrier (fail-closed),
 * - normalize inbound webhook messages into canonical semantic interaction events,
 * - deliver outbound responses through the injected transport (core owns pacing).
 */
export class WhatsAppChannel {
  /** Declarative capability manifest consumed by the core (never enforced here). */
  public readonly capabilities: ChannelCapabilities = {
    pacing: {
      streamMode: 'accumulated',
      minEditIntervalMs: WHATSAPP_MIN_EDIT_INTERVAL_MS,
    },
    text: {
      maxMessageLength: WHATSAPP_MESSAGE_MAX_LENGTH,
      supportsMarkdown: false,
    },
    media: {
      supportedTypes: ['image', 'audio', 'video', 'document', 'sticker', 'location', 'contact'],
      maxPayloadBytes: WHATSAPP_MAX_PAYLOAD_BYTES,
    },
    interaction: {
      supportsButtons: true,
      supportsReactions: false,
      supportsThreads: false,
    },
    rich: {
      supportsEmbeds: false,
      supportsComponents: true,
    },
  };

  public readonly channelId = WHATSAPP_CHANNEL_ID;
  public readonly surface = WHATSAPP_SURFACE;

  private readonly config: WhatsAppChannelConfig;
  private readonly deps: WhatsAppChannelDeps;
  private readonly allowedUserIds: readonly string[] | null;
  private started = false;

  constructor(config: WhatsAppChannelConfig, deps: WhatsAppChannelDeps) {
    if (!config || typeof config.botToken !== 'string' || config.botToken.trim().length === 0) {
      throw new Error('WhatsAppChannel requires a botToken.');
    }
    this.config = config;
    this.deps = deps;
    const allowlist = (config.allowedUserIds ?? []).map((id) => String(id).trim()).filter((id) => id.length > 0);
    this.allowedUserIds = allowlist.length > 0 ? allowlist : null;
  }

  /**
   * Lifecycle start. The WhatsApp transport (Cloud API / bridge) is injected
   * and owned by the composition root, so starting the channel is the
   * canonical lifecycle gate: after start() the channel reports itself as
   * the active WhatsApp channel.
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

  /** Readiness snapshot consumed by the core to decide routing eligibility. */
  public readiness(): { channel: 'whatsapp'; started: boolean; ready: boolean } {
    return {
      channel: WHATSAPP_CHANNEL_ID,
      started: this.started,
      ready: this.started && Boolean(this.deps.transport),
    };
  }

  /**
   * Ingests a raw WhatsApp Cloud API webhook message. Fail-closed: returns
   * `null` unless the phone number resolves, the actor is authorized, the
   * action barrier admits the ingress action, and the interaction normalizes
   * into a semantic event. The admission is always released once
   * normalization ends.
   */
  public async ingest(payload: unknown): Promise<ChannelSemanticInteractionEvent | null> {
    const narrow = narrowInboundPayload(payload);
    const phoneNumber = resolvePhoneNumber(narrow);
    if (!phoneNumber) return null;
    if (!this.isAuthorized(payload)) return null;
    const raw = resolveRawInteraction(narrow);
    if (!raw) return null;
    const sessionId = this.resolveSessionId(payload);
    const admission = await this.deps.barrier.admit(sessionId, WHATSAPP_INGRESS_ACTION);
    if (!admission) return null;
    try {
      const event = this.deps.surfaceOps.parseSurfaceInteraction({
        surface: WHATSAPP_SURFACE,
        raw,
        kindHint: resolveKindHint(narrow),
        actorId: phoneNumber,
        sessionId,
        metadata: {
          platform: WHATSAPP_CHANNEL_ID,
          phoneNumber,
          userId: phoneNumber,
          messageId: resolveMessageId(narrow),
          messageType: typeof narrow.type === 'string' ? narrow.type : null,
        },
      });
      return event;
    } finally {
      admission.release();
    }
  }

  /**
   * Delivers a canonical agent response to a WhatsApp phone number. The text
   * is split into transport-sized chunks (the core manages pacing BETWEEN
   * sends — this method never sleeps). WhatsApp carries plain text, so no
   * markdown fallback is required.
   */
  public async sendResponse(phoneNumber: string, response: CanonicalAgentResponse): Promise<void> {
    if (!phoneNumber || typeof phoneNumber !== 'string') {
      throw new Error('WhatsAppChannel.sendResponse requires a phoneNumber.');
    }
    const text = response?.text;
    if (typeof text !== 'string' || text.trim().length === 0) return;
    const chunks = this.splitIntoChunks(text, this.capabilities.text.maxMessageLength);
    for (const chunk of chunks) {
      await this.deps.transport.sendMessage(phoneNumber, chunk);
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
      channel: WHATSAPP_CHANNEL_ID,
      surface: WHATSAPP_SURFACE,
    };
    const result = bus.emit(type, enriched);
    if (result instanceof Promise) {
      result.catch(() => undefined);
    }
  }

  /**
   * Splits text into chunks of at most `maxSize` characters (default 4096,
   * the WhatsApp Cloud API documented text ceiling). Deterministic slicing:
   * the chunks concatenated in order always reproduce the original text.
   */
  public splitIntoChunks(text: string, maxSize: number = WHATSAPP_MESSAGE_MAX_LENGTH): string[] {
    if (typeof text !== 'string' || text.length === 0) return [];
    const limit = typeof maxSize === 'number' && Number.isFinite(maxSize) && maxSize > 0
      ? Math.floor(maxSize)
      : WHATSAPP_MESSAGE_MAX_LENGTH;
    if (text.length <= limit) return [text];
    const chunks: string[] = [];
    for (let offset = 0; offset < text.length; offset += limit) {
      chunks.push(text.slice(offset, offset + limit));
    }
    return chunks;
  }

  /**
   * Allowlist gate. When no allowlist is configured the channel is open;
   * when one is configured, only listed WhatsApp user ids (phone numbers)
   * pass — a payload without a resolvable phone number is rejected
   * (fail-closed).
   */
  public isAuthorized(payload: unknown): boolean {
    if (this.allowedUserIds === null) return true;
    const phoneNumber = resolvePhoneNumber(narrowInboundPayload(payload));
    if (!phoneNumber) return false;
    return isOwnerIdentity(phoneNumber, this.allowedUserIds);
  }

  /** Resolves the canonical session id for a payload: `whatsapp:${phoneNumber}`. */
  public resolveSessionId(payload: unknown): string {
    const phoneNumber = resolvePhoneNumber(narrowInboundPayload(payload));
    return `${WHATSAPP_CHANNEL_ID}:${phoneNumber}`;
  }
}
