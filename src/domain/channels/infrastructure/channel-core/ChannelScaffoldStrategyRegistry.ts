import type { PlatformKey } from '../../../../contracts/core/PlatformContract.js';
import type { ChannelScaffoldStrategy } from './ChannelScaffoldStrategy.js';
import { CHANNEL_SCAFFOLD_STRATEGIES, defaultChannelScaffoldStrategy } from './ChannelScaffoldStrategies.js';

type RegisteredChannelScaffoldStrategy = ChannelScaffoldStrategy & { channelId: PlatformKey };

export class ChannelScaffoldStrategyRegistry {
  private readonly strategiesByChannelId: ReadonlyMap<PlatformKey, RegisteredChannelScaffoldStrategy>;

  constructor(strategies: readonly ChannelScaffoldStrategy[] = CHANNEL_SCAFFOLD_STRATEGIES) {
    this.strategiesByChannelId = new Map(
      strategies
        .filter((strategy): strategy is RegisteredChannelScaffoldStrategy => strategy.channelId !== null)
        .map((strategy) => [strategy.channelId, strategy]),
    );
  }

  public get(channelId: PlatformKey): ChannelScaffoldStrategy {
    return this.strategiesByChannelId.get(channelId) || defaultChannelScaffoldStrategy;
  }
}
