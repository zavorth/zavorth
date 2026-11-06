import { NodeHealth } from './NodeHealth';
import { TokenAccounting } from './TokenAccounting';

export class TelemetryAggregate {
  public constructor(
    public readonly localEngineHealth: NodeHealth,
    public readonly remoteNodes: ReadonlyArray<NodeHealth>,
    public readonly tokens: TokenAccounting,
    public readonly activeTaskCount: number,
    public readonly connectedChannelsCount: number,
    public readonly lastRefreshedAt: string,
  ) {}

  public static initialize(): TelemetryAggregate {
    const defaultLocalNode = new NodeHealth(
      'engine-local',
      'Zavorth Local Runtime',
      'online',
      12,
      142,
      ['desktop', 'cli', 'web'],
      new Date().toISOString(),
    );

    return new TelemetryAggregate(
      defaultLocalNode,
      [],
      TokenAccounting.zero(),
      0,
      3,
      new Date().toISOString(),
    );
  }

  public withUpdatedTokens(tokens: TokenAccounting): TelemetryAggregate {
    return new TelemetryAggregate(
      this.localEngineHealth,
      this.remoteNodes,
      tokens,
      this.activeTaskCount,
      this.connectedChannelsCount,
      new Date().toISOString(),
    );
  }

  public withNodeStatus(localHealth: NodeHealth, remoteNodes: ReadonlyArray<NodeHealth>): TelemetryAggregate {
    return new TelemetryAggregate(
      localHealth,
      remoteNodes,
      this.tokens,
      this.activeTaskCount,
      this.connectedChannelsCount,
      new Date().toISOString(),
    );
  }
}
