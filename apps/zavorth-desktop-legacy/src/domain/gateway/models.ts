export type GatewayAuthMode = 'local' | 'token' | 'bearer' | 'oauth'

export interface GatewayConnectionDescriptor {
  connectionId: string | null
  baseUrl: string
  wsUrl: string
  authMode: GatewayAuthMode
  token?: string
  isRemote: boolean
}

export interface GatewayHealthStatus {
  ok: boolean
  version: string
  uptimeSeconds: number
  connectedAgents: number
  platform: string
}
