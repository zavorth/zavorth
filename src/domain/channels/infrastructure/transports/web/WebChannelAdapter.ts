import { logger } from '../../../../../logger.js';
import type { GatewayChannelAdapter } from '../../../../../gateways/GatewayChannelAdapter.js';
import type { GatewayEventBus } from '../../../../../gateways/events/GatewayEventBus.js';
import type { PublicApiRouter } from '../../../../../api/public/PublicApiRouter.js';

export class WebChannelAdapter implements GatewayChannelAdapter {
  public readonly id = 'web';
  public readonly name = 'REST/SSE/WS Web App';
  public readonly type = 'duplex' as const;

  constructor(
    private readonly eventBus: GatewayEventBus,
    private readonly apiRouter: PublicApiRouter,
  ) {}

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
}
