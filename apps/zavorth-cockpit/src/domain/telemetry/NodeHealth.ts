export type RuntimeConnectivityState = 'connected' | 'connecting' | 'disconnected' | 'reconnecting';

export interface NodeHealth {
  readonly state: RuntimeConnectivityState;
  readonly host: string;
  readonly port: number;
  readonly latencyMs: number;
  readonly activeMissionsCount: number;
  readonly heapUsedMb: number;
  readonly uptimeSeconds: number;
}
