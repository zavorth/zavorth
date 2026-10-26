import type { GatewayEventBus } from '../events/GatewayEventBus.js';
import { logger } from '../../../../../logger.js';

export type GatewayState = 'uninitialized' | 'core_ready' | 'surface_ready' | 'channel_ready' | 'error' | 'shutdown';

export class GatewayLifecycle {
  private state: GatewayState = 'uninitialized';
  private readonly bootTime: number = Date.now();

  constructor(private readonly eventBus: GatewayEventBus) {}

  public getState(): GatewayState {
    return this.state;
  }

  public getUptime(): number {
    return Math.floor((Date.now() - this.bootTime) / 1000);
  }

  public async transitionTo(newState: GatewayState): Promise<void> {
    const oldState = this.state;
    this.state = newState;

    if (newState === 'core_ready') {
      await this.eventBus.emit({ type: 'gateway_starting' });
    } else if (newState === 'surface_ready') {
      await this.eventBus.emit({ type: 'gateway_ready', uptime: this.getUptime() });
    }

    logger.info(`[GatewayLifecycle] Status transition: ${oldState} -> ${newState}`);
  }
}
