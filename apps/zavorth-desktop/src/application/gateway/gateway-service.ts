import type { GatewayPort, GatewayConnectionDescriptor, GatewayHealthStatus } from '@/domain/gateway'
import { hermesApi } from '@/hermes'

export class DesktopGatewayApplicationService implements GatewayPort {
  async getConnection(): Promise<GatewayConnectionDescriptor> {
    const bridge = window.zavorthDesktop || window.hermesDesktop
    const raw = await bridge.getConnection()
    return {
      connectionId: raw?.connectionId ?? null,
      baseUrl: raw?.baseUrl ?? '',
      wsUrl: raw?.wsUrl ?? '',
      authMode: (raw?.authMode as any) ?? 'local',
      token: raw?.token,
      isRemote: Boolean(raw?.connectionId)
    }
  }

  async checkHealth(): Promise<GatewayHealthStatus> {
    const status = await hermesApi<any>({ path: '/api/status' })
    return {
      ok: Boolean(status?.ok),
      version: String(status?.version ?? '2.0.0'),
      uptimeSeconds: Number(status?.uptime ?? 0),
      connectedAgents: Number(status?.active_agents ?? 0),
      platform: String(status?.platform ?? process.platform)
    }
  }

  async sendRequest<TResult>(method: string, params?: Record<string, unknown>): Promise<TResult> {
    return hermesApi<TResult>({
      path: '/api/rpc',
      method: 'POST',
      body: { method, params }
    })
  }
}

export const gatewayApplicationService = new DesktopGatewayApplicationService()
