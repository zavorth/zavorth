export type NodeConnectivityStatus = 'online' | 'degraded' | 'offline';

export class NodeHealth {
  public constructor(
    public readonly nodeId: string,
    public readonly label: string,
    public readonly status: NodeConnectivityStatus,
    public readonly latencyMs: number,
    public readonly memoryUsageMb: number,
    public readonly activeChannels: ReadonlyArray<string>,
    public readonly lastHeartbeatAt: string,
  ) {}

  public isHealthy(): boolean {
    return this.status === 'online' && this.latencyMs < 500;
  }
}
