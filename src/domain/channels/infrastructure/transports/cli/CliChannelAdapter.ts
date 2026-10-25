import { logger } from '../../../../../logger.js';
import type { GatewayChannelAdapter } from '../../../../../gateways/GatewayChannelAdapter.js';
import type { GatewayEventBus } from '../../../../../gateways/events/GatewayEventBus.js';
import type { IChannelGatewayAdapter } from '../../../../../runtime/channel-core/ChannelGatewayAdapterContract.js';
import type { CentralChannelRuntimeContract } from '../../../../../runtime/channel-core/CentralChannelRuntimeContract.js';

export class CliChannelAdapter implements GatewayChannelAdapter, IChannelGatewayAdapter {
  public readonly id = 'cli';
  public readonly platform = 'cli' as const;
  public readonly name = 'Text CLI / REPL';
  public readonly type = 'sync' as const;
  private runtime: CentralChannelRuntimeContract | null = null;
  private started = false;

  constructor(private readonly eventBus?: GatewayEventBus) {}

  public async initialize(): Promise<void> {
    this.started = true;
    logger.info('[Gateway] CLI Channel initialized. Listening on STDIN.');
  }

  public async shutdown(): Promise<void> {
    this.started = false;
    logger.info('[Gateway] CLI Channel closed.');
  }

  public start(): void {
    this.started = true;
  }

  public stop(): void {
    this.started = false;
  }

  public isStarted(): boolean {
    return this.started;
  }

  public attachCentralChannelRuntime(runtime: CentralChannelRuntimeContract): void {
    this.runtime = runtime;
  }

  public getCentralChannelRuntime(): CentralChannelRuntimeContract | null {
    return this.runtime;
  }

  public async onMessageReceived(payload: string): Promise<void> {
    if (this.eventBus) {
      await this.eventBus.emit({
        type: 'public_ws',
        payload: { id: 'cliloc', type: 'command', payload: { command: payload } },
      });
    }
  }

  public async sendMessage(payload: string): Promise<void> {
    process.stdout.write(`[Zavorth] ${payload}\n`);
  }

  public async sendToChat(chatId: string, text: string): Promise<void> {
    process.stdout.write(`[Session ${chatId}] ${text}\n`);
  }

  public async deleteMessage(chatId: string, messageId: string): Promise<boolean> {
    logger.info(`[CliChannelAdapter] Deleting CLI message ${messageId} in chat ${chatId}`);
    return true;
  }
}
