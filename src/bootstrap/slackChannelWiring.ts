/**
 * SlackChannel production wiring (Phase C4.6 tier-1 wiring swap).
 *
 * The canonical SlackChannel is now the official Slack channel at boot:
 * `buildSurfaceGateways` instantiates SlackChannelGateway, a
 * SlackGateway-compatible facade whose Slack lifecycle is OWNED by the
 * canonical channel — `slackChannel.start()` gates the legacy activation
 * seam. The legacy SlackGateway surface spine (webhook ingress with signed
 * verification, local outbox, doctor) is preserved as the facade's
 * implementation detail (not deleted) until the core migrates its surface
 * wiring onto the canonical channel in later phases.
 *
 * Tokenless boots keep the exact legacy behavior (channel null → dormant
 * without aborting the boot loop).
 */

import { config } from '../config/index.js';
import { SlackGateway } from '../domain/channels/infrastructure/transports/slack/SlackGateway.js';
import {
  SlackChannel,
  type SlackTransportApi,
} from '../domain/channels/infrastructure/transports/slack/SlackChannel.js';
import { createCanonicalChannelCoreDeps } from './canonicalChannelWiringSupport.js';

/**
 * SlackGateway-compatible facade exposing the canonical SlackChannel as the
 * official Slack channel. Everything the bootstrap and the platform routes
 * consume from a SlackGateway is inherited untouched; only the Slack
 * lifecycle seam moves onto the canonical channel.
 */
export class SlackChannelGateway extends SlackGateway {
  /**
   * Canonical Slack channel owning the Slack boot lifecycle. Null only when
   * the bot token is not configured — tokenless boots keep the exact legacy
   * behavior.
   */
  public readonly slackChannel: SlackChannel | null;

  constructor(
    broker?: ConstructorParameters<typeof SlackGateway>[0],
    runtime?: ConstructorParameters<typeof SlackGateway>[1],
  ) {
    super(broker, runtime);
    this.slackChannel = String(config.slackBotToken || '').trim().length > 0
      ? new SlackChannel(
          { botToken: config.slackBotToken },
          {
            ...createCanonicalChannelCoreDeps(),
            transport: this.buildLegacyTransport(),
          },
        )
      : null;
  }

  /**
   * Phase C4.6 seam: the canonical SlackChannel owns the Slack boot
   * lifecycle. The legacy activation seam runs first (real I/O: dirs,
   * status, transport mode); when it survives, the canonical channel gates
   * its lifecycle flag on top. Tokenless boots keep the exact legacy path.
   */
  public override async start(): Promise<void> {
    await super.start();
    if (this.slackChannel) {
      await this.slackChannel.start();
    }
  }

  public override async stop(): Promise<void> {
    if (this.slackChannel) {
      await this.slackChannel.stop();
    }
    await super.stop();
  }

  public override isStarted(): boolean {
    if (!this.slackChannel) {
      return super.isStarted();
    }
    return this.slackChannel.isStarted();
  }

  /**
   * Transport adapter binding the canonical channel to the legacy gateway:
   * sends go through the same Slack API / local outbox the legacy surface
   * stack uses. The legacy reply/edit seams are private on the gateway, so
   * they are reached structurally until the legacy send spine exposes them
   * publicly.
   */
  private buildLegacyTransport(): SlackTransportApi {
    const legacySendSeam = this as unknown as {
      replyToChannel: (channelId: string, text: string, threadTs: string | null) => Promise<void>;
      editSlackMessage: (channelId: string, messageId: string, text: string) => Promise<void>;
    };
    return {
      sendMessage: async (channelId, text, options) => {
        await legacySendSeam.replyToChannel(channelId, text, options?.threadTs ?? null);
        // The legacy seam does not surface the platform message id; the
        // receipt carries the requested thread context only.
        return { messageId: '', threadTs: options?.threadTs ?? null };
      },
      updateMessage: async (channelId, messageId, text) => {
        await legacySendSeam.editSlackMessage(channelId, messageId, text);
      },
      uploadFile: async () => {
        throw new Error('Slack media upload seam is not exposed by the legacy gateway yet.');
      },
    };
  }
}
