import type { GatewayConnectionDescriptor, GatewayHealthStatus } from './models'

export interface GatewayPort {
  getConnection(): Promise<GatewayConnectionDescriptor>
  checkHealth(): Promise<GatewayHealthStatus>
  sendRequest<TResult>(method: string, params?: Record<string, unknown>): Promise<TResult>
}
