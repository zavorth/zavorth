import type { GatewayChannelAdapter } from '../../../../../gateways/GatewayChannelAdapter.js';
import type { GatewayEventBus } from '../../../../../gateways/events/GatewayEventBus.js';
import { logger } from '../../../../../logger.js';
import { getChannelSetupGuidanceRegistry } from '../../../application/setup-guidance/ChannelSetupGuidanceRegistry.js';
import { telegramSetupGuidance } from './telegramSetupGuidance.js';

export class TelegramChannelHostAdapter implements GatewayChannelAdapter {
  public readonly id = 'telegram';
  public readonly name = 'Telegram Bot API';
  public readonly type = 'async' as const;

  /**
   * Declared setup guidance for this channel (env vars, apply summary,
   * next steps, action hints). Registered in the constructor so the
   * central setup services consult the declaration, never channel names.
   */
  public readonly setupGuidance = telegramSetupGuidance;

  constructor(
    private readonly eventBus: GatewayEventBus,
    private readonly botToken: string = '',
  ) {
    getChannelSetupGuidanceRegistry().register(this.setupGuidance);
  }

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
