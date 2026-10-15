import type { ChannelCapabilities } from '../../../../domain/channels/application/capabilities/ZavorthChannelCapabilitiesService.js';
import type { ChannelSetupGuidance } from '../../application/setup-guidance/ChannelSetupGuidanceContract.js';

export interface GatewayChannelAdapter {
  id: string; // e.g., 'telegram', 'web', 'whatsapp', 'cli', 'acp-generic'
  name: string;
  type: 'sync' | 'async' | 'duplex';

  /**
   * Declared setup guidance for this channel (env vars, apply summary, next
   * steps). The adapter declares what its transport requires; central setup
   * services consult the declaration and never name a channel.
   */
  readonly setupGuidance?: ChannelSetupGuidance;

  /**
   * Declared capabilities of the channel (buttons, rich embeds, audio, media, markdown).
   * Optional: adapters declare what their transport supports so the universal presentation
   * engine formats responses dynamically without channel-specific hardcoding.
   */
  readonly capabilities?: Partial<ChannelCapabilities>;

  /**
   * Declared outbound message size limit used by the shared formatting
   * pipeline. Optional: adapters without a hard platform limit omit it.
   */
  readonly messageCharLimit?: number;

  /**
   * Optional API negotiation of the effective outbound message size limit,
   * invoked once during channel registration when implemented. Returns the
   * negotiated limit, or null to keep the declared limit.
   */
  negotiateMessageCharLimit?(): Promise<number | null>;

  initialize(): Promise<void>;
  shutdown(): Promise<void>;

  // Channels may emit events inward
  onMessageReceived?(payload: unknown): Promise<unknown>;

  // Channels may receive generic payloads outward
  sendMessage?(payload: unknown): Promise<unknown>;

  /**
   * Renews a chat presence indicator (for example a "typing" action) for
   * transports that support live presence. Optional: outbox-based transports
   * without a presence API simply do not implement it.
   */
  renewTyping?(chatId: string): Promise<void>;

  /**
   * Deletes a message from the remote chat platform when supported.
   * Enables pre-ingestion security traps to eradicate raw secrets from chat history.
   */
  deleteMessage?(chatId: string, messageId: string): Promise<boolean | void>;
}
