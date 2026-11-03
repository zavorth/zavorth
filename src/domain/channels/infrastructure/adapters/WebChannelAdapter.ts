import { logger } from '../../../../logger.js';
import type { GatewayChannelAdapter } from '../gateway/GatewayChannelAdapter.js';
import type { GatewayEventBus } from '../../../../infrastructure/gateway/src/gateways/events/GatewayEventBus.js';
import type { PublicApiRouter } from '../../../../api/public/PublicApiRouter.js';
import { getChannelSetupGuidanceRegistry } from '../../application/setup-guidance/ChannelSetupGuidanceRegistry.js';
import { webSetupGuidance } from './webSetupGuidance.js';

export class WebChannelAdapter implements GatewayChannelAdapter {
  public readonly id = 'web';
  public readonly name = 'REST/SSE/WS Web App';
  public readonly type = 'duplex' as const;

  /**
   * Declared setup guidance for this channel (action hints; the web
   * surface has no setup env vars). Registered in the constructor so the
   * central setup services consult the declaration, never channel names.
   */
  public readonly setupGuidance = webSetupGuidance;

  constructor(
    private readonly eventBus: GatewayEventBus,
    private readonly apiRouter: PublicApiRouter,
  ) {
    getChannelSetupGuidanceRegistry().register(this.setupGuidance);
  }

  public async initialize(): Promise<void> {
    logger.info('[Gateway] Web Channel initialized (HTTP/WS endpoints routed).');
  }

  public async shutdown(): Promise<void> {
    logger.info('[Gateway] Web Channel closed.');
  }

  public async onMessageReceived(_payload: unknown): Promise<void> {
    // Inbound socket/HTTP traffic handler
  }

  public async sendMessage(_payload: unknown): Promise<void> {
    // Outbound broadcast via SSE/WS
  }

  public async deleteMessage(chatId: string, messageId: string): Promise<boolean> {
    logger.info(`[WebChannelAdapter] Deleting web message ${messageId} in chat ${chatId}`);
    return true;
  }
}
