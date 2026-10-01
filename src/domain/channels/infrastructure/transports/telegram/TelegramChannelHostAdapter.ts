import type { GatewayChannelAdapter } from '../../../../../gateways/GatewayChannelAdapter.js';
import type { GatewayEventBus } from '../../../../../gateways/events/GatewayEventBus.js';
import { logger } from '../../../../../logger.js';

export class TelegramChannelHostAdapter implements GatewayChannelAdapter {
  public readonly id = 'telegram';
  public readonly name = 'Telegram Bot API';
  public readonly type = 'async' as const;

  constructor(
    private readonly eventBus: GatewayEventBus,
    private readonly botToken: string = '',
  ) {}

  public async initialize(): Promise<void> {
    if (!this.botToken) return;
    logger.info('[Gateway] Telegram Channel initialized.');
  }

  public async shutdown(): Promise<void> {
    logger.info('[Gateway] Telegram Channel closed.');
  }

  public async onMessageReceived(_payload: unknown): Promise<void> {}

  public async sendMessage(_payload: unknown): Promise<void> {}
}
