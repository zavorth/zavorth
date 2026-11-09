import type { GatewayPort, GatewayConnectionDescriptor, GatewayHealthStatus } from '@/domain/gateway'
import { zavorthApi } from '@/zavorth'

export class DesktopGatewayApplicationService implements GatewayPort {
  async getConnection(): Promise<GatewayConnectionDescriptor> {
    const bridge = window.zavorthDesktop || window.zavorthDesktop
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
    try {
      const status = await zavorthApi<any>({ path: '/api/v1/status' })
      return {
        ok: Boolean(status?.ok ?? status?.status === 'ready'),
        version: String(status?.data?.version ?? status?.version ?? '2.0.0'),
        uptimeSeconds: Number(status?.data?.uptime ?? status?.uptime ?? 0),
        connectedAgents: Number(status?.data?.active_agents ?? status?.active_agents ?? 1),
        platform: String(status?.platform ?? process.platform)
      }
    } catch {
      const fallback = await zavorthApi<any>({ path: '/api/status' })
      return {
        ok: Boolean(fallback?.ok),
        version: String(fallback?.version ?? '2.0.0'),
        uptimeSeconds: Number(fallback?.uptime ?? 0),
        connectedAgents: Number(fallback?.active_agents ?? 0),
        platform: String(fallback?.platform ?? process.platform)
      }
    }
  }

  async sendRequest<TResult>(method: string, params?: Record<string, unknown>): Promise<TResult> {
    return zavorthApi<TResult>({
      path: '/api/rpc',
      method: 'POST',
      body: { method, params }
    })
  }
}

export const gatewayApplicationService = new DesktopGatewayApplicationService()
