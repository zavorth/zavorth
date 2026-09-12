import { logger } from '../../../logger.js';
import type { GatewayChannelAdapter } from '../../GatewayChannelAdapter.js';
import type { GatewayEventBus } from '../../events/GatewayEventBus.js';

export class CliChannelAdapter implements GatewayChannelAdapter {
  public readonly id = 'cli';
  public readonly name = 'Text CLI / REPL';
  public readonly type = 'sync' as const;

  constructor(private readonly eventBus: GatewayEventBus) {}

  public async initialize(): Promise<void> {
    logger.info('[Gateway] CLI Channel initialized. Listening on STDIN.');
  }

  public async shutdown(): Promise<void> {
    logger.info('[Gateway] CLI Channel closed.');
  }

  public async onMessageReceived(payload: string): Promise<void> {
    await this.eventBus.emit({
      type: 'public_ws',
      payload: { id: 'cliloc', type: 'command', payload: { command: payload } },
    });
  }

  public async sendMessage(payload: string): Promise<void> {
    process.stdout.write(`[Zavorth] ${payload}\n`);
  }
}
