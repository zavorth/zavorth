import { MessageChannel, PlatformGatewayContract, PlatformKey } from './PlatformContract.js';

export type MessageTransportKind = 'text' | 'slash_command' | 'interaction';

/**
 * Structural shape of the natural-route hint attached to a message context.
 * Mirrors NaturalRouteDecision from the cognitive firewall without coupling
 * this contract layer to the runtime implementation.
 */
export type NaturalRouteHint = {
  classified: boolean;
  skipCommandRouting: boolean;
  intentCategory: string;
  useFastModel: boolean;
  firewallStats: string;
  suggestedInternalCommand: string | null;
  legacyFallbackCommand: string;
};

export type MessageAttachment = {
  id?: string | null;
  name?: string | null;
  url?: string | null;
  contentType?: string | null;
  size?: number | null;
};

/**
 * Channel-supplied authority context for governed command planes (for
 * example self-modification core paths): BUILD mode active plus the actor's
 * owner/trusted standing. A channel that cannot attest authority simply
 * omits the provider and the plane stays fail-closed.
 */
export type SurfacePolicyContext = {
  buildMode?: boolean;
  ownerOrTrusted?: boolean;
};

export interface IMessageContext {
  platform: MessageChannel;
  userId: string;
  chatId: string;
  isGroup: boolean;
  /** Human-readable sender label from the channel (used for participant attribution). */
  senderDisplayName?: string | null;
  rawText: string;
  messageId?: string | null;
  channelId?: string | null;
  threadId?: string | null;
  transport?: MessageTransportKind;
  attachments?: MessageAttachment[];
  inlineData?: Array<{ mimeType: string; data: string }>;
  composerPayload?: Record<string, unknown> | null;
  nativeCommand?: {
    name: string;
    args?: string | null;
    options?: Record<string, unknown> | null;
  } | null;
  /**
   * Preferred language tag for localized replies (BCP-47-ish).
   * Absent or unrecognized tags resolve through the localization service
   * fallback chain, never blocking any locale from being served.
   */
  locale?: string | null;
  /**
   * Actor-bound authority context for governed command planes. Each channel
   * supplies its own (mode manager + role table); absence keeps the planes
   * fail-closed instead of guessing authority.
   */
  policyContextProvider?: () => SurfacePolicyContext;
  reply: (text: string, options?: Record<string, unknown>) => Promise<void>;
  editMessage: (messageId: string, text: string) => Promise<void>;
  __naturalRoute?: NaturalRouteHint;
}

export interface IMessageBroker {
  registerGateway(platform: PlatformKey, gateway: PlatformGatewayContract): void;
  processMessage(ctx: IMessageContext): Promise<void>;
  broadcast(message: string, roles?: string[]): Promise<void>;
}
