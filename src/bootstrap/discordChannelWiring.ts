/**
 * DiscordChannel production wiring (Phase C4.6 tier-1 wiring swap).
 *
 * The canonical DiscordChannel is now the official Discord channel at boot:
 * `buildSurfaceGateways` instantiates DiscordChannelGateway, a
 * DiscordGateway-compatible facade whose Discord lifecycle is OWNED by the
 * canonical channel — `discordChannel.start()` gates the legacy activation
 * seam. The legacy DiscordGateway surface spine (local outbox envelopes,
 * snowflake validation, doctor) is preserved as the facade's implementation
 * detail (not deleted) until the core migrates its surface wiring onto the
 * canonical channel in later phases.
 *
 * Tokenless boots keep the exact legacy behavior (the bridge gateway branch
 * in `buildSurfaceGateways` stays untouched; the facade never boots a
 * channel without credentials).
 */

import { config } from '../config/index.js';
import { DiscordGateway } from '../domain/channels/infrastructure/transports/discord/DiscordGateway.js';
import {
  DiscordChannel,
  type DiscordTransportApi,
} from '../domain/channels/infrastructure/transports/discord/DiscordChannel.js';
import { createCanonicalChannelCoreDeps } from './canonicalChannelWiringSupport.js';

/**
 * DiscordGateway-compatible facade exposing the canonical DiscordChannel as
 * the official Discord channel. Everything the bootstrap consumes from a
 * DiscordGateway is inherited untouched; only the Discord lifecycle seam
 * moves onto the canonical channel.
 */
export class DiscordChannelGateway extends DiscordGateway {
  /**
   * Canonical Discord channel owning the Discord boot lifecycle. Null only
   * when the bot token is not configured — tokenless boots keep the exact
   * legacy behavior.
   */
  public readonly discordChannel: DiscordChannel | null;

  constructor(
    broker?: ConstructorParameters<typeof DiscordGateway>[0],
    runtime?: ConstructorParameters<typeof DiscordGateway>[1],
  ) {
    super(broker, runtime);
    this.discordChannel = String(config.discordBotToken || '').trim().length > 0
      ? new DiscordChannel(
          { botToken: config.discordBotToken },
          {
            ...createCanonicalChannelCoreDeps(),
            transport: this.buildLegacyTransport(),
          },
        )
      : null;
  }

  /**
   * Phase C4.6 seam: the canonical DiscordChannel owns the Discord boot
   * lifecycle. The legacy activation seam runs first (real I/O: dirs,
   * status, allowlists); when it survives, the canonical channel gates its
   * lifecycle flag on top. Tokenless boots keep the exact legacy path.
   */
  public override async start(): Promise<void> {
    await super.start();
    if (this.discordChannel) {
      await this.discordChannel.start();
    }
  }

  public override async stop(): Promise<void> {
    if (this.discordChannel) {
      await this.discordChannel.stop();
    }
    await super.stop();
  }

  public override isStarted(): boolean {
    if (!this.discordChannel) {
      return super.isStarted();
    }
    return this.discordChannel.isStarted();
  }

  /**
   * Transport adapter binding the canonical channel to the legacy gateway:
   * sends go through the same local outbox envelopes the legacy surface
   * stack uses. The legacy outbox seam is private on the gateway, so it is
   * reached structurally until the legacy send spine exposes it publicly.
   */
  private buildLegacyTransport(): DiscordTransportApi {
    const legacySendSeam = this as unknown as {
      writeEnvelope: (
        message: string,
        recipient: string,
        extra?: { kind?: 'reply' | 'broadcast' | 'edit'; guildId?: string | null; threadId?: string | null },
      ) => void;
    };
    return {
      sendMessage: async (channelId, text) => {
        legacySendSeam.writeEnvelope(text, channelId, { kind: 'reply' });
        // The legacy outbox seam does not surface the platform message id.
        return { messageId: '', threadId: null };
      },
      updateMessage: async (channelId, messageId, text) => {
        legacySendSeam.writeEnvelope(text, channelId, { kind: 'edit' });
      },
      uploadFile: async () => {
        throw new Error('Discord media upload seam is not exposed by the legacy gateway yet.');
      },
    };
  }
}
