/**
 * WhatsAppChannel production wiring (Phase C4.6 tier-1 wiring swap).
 *
 * The canonical WhatsAppChannel is now the official WhatsApp channel at
 * boot: `buildSurfaceGateways` instantiates WhatsAppChannelGateway, a
 * WhatsAppGateway-compatible facade whose WhatsApp lifecycle is OWNED by
 * the canonical channel — `whatsappChannel.start()` gates the legacy
 * activation seam (including the declared bridge-supervisor sidecar and the
 * inbound poller binding, both preserved). The legacy WhatsAppGateway
 * surface spine (signed webhook ingress, Cloud API sends, QR lifecycle,
 * doctor) is preserved as the facade's implementation detail (not deleted)
 * until the core migrates its surface wiring onto the canonical channel in
 * later phases.
 *
 * Tokenless boots keep the exact legacy behavior (channel null → dormant
 * without aborting the boot loop).
 */

import { config } from '../config/index.js';
import { WhatsAppGateway } from '../domain/channels/infrastructure/transports/whatsapp/WhatsAppGateway.js';
import {
  WhatsAppChannel,
  type WhatsAppTransportApi,
} from '../domain/channels/infrastructure/transports/whatsapp/WhatsAppChannel.js';
import { createCanonicalChannelCoreDeps } from './canonicalChannelWiringSupport.js';

/**
 * WhatsAppGateway-compatible facade exposing the canonical WhatsAppChannel
 * as the official WhatsApp channel. Everything the bootstrap, the platform
 * routes and the bridge supervisor consume from a WhatsAppGateway is
 * inherited untouched; only the WhatsApp lifecycle seam moves onto the
 * canonical channel.
 */
export class WhatsAppChannelGateway extends WhatsAppGateway {
  /**
   * Canonical WhatsApp channel owning the WhatsApp boot lifecycle. Null
   * only when the bot token is not configured — tokenless boots keep the
   * exact legacy behavior.
   */
  public readonly whatsappChannel: WhatsAppChannel | null;

  constructor(
    broker?: ConstructorParameters<typeof WhatsAppGateway>[0],
    runtime?: ConstructorParameters<typeof WhatsAppGateway>[1],
  ) {
    super(broker, runtime);
    this.whatsappChannel = String(config.whatsappBotToken || '').trim().length > 0
      ? new WhatsAppChannel(
          { botToken: config.whatsappBotToken },
          {
            ...createCanonicalChannelCoreDeps(),
            transport: this.buildLegacyTransport(),
          },
        )
      : null;
  }

  /**
   * Phase C4.6 seam: the canonical WhatsAppChannel owns the WhatsApp boot
   * lifecycle. The legacy activation seam runs first (real I/O: runtime
   * paths, inbound poller binding, supervisor sidecar); when it survives,
   * the canonical channel gates its lifecycle flag on top. Tokenless boots
   * keep the exact legacy path.
   */
  public override async start(): Promise<void> {
    await super.start();
    if (this.whatsappChannel) {
      await this.whatsappChannel.start();
    }
  }

  public override async stop(): Promise<void> {
    if (this.whatsappChannel) {
      await this.whatsappChannel.stop();
    }
    await super.stop();
  }

  public override isStarted(): boolean {
    if (!this.whatsappChannel) {
      return super.isStarted();
    }
    return this.whatsappChannel.isStarted();
  }

  /**
   * Transport adapter binding the canonical channel to the legacy gateway:
   * sends go through the same Cloud API / local outbox reply path the
   * legacy surface stack uses. The legacy reply seam is private on the
   * gateway, so it is reached structurally until the legacy send spine
   * exposes it publicly.
   */
  private buildLegacyTransport(): WhatsAppTransportApi {
    const legacySendSeam = this as unknown as {
      replyToChat: (chatId: string, text: string, replyToMessageId: string | null) => Promise<void>;
    };
    return {
      sendMessage: async (phoneNumber, text, options) => {
        await legacySendSeam.replyToChat(phoneNumber, text, options?.replyToMessageId ?? null);
        // The legacy seam does not surface the platform message id.
        return { messageId: '' };
      },
      uploadFile: async () => {
        throw new Error('WhatsApp media upload seam is not exposed by the legacy gateway yet.');
      },
    };
  }
}
