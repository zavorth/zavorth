/**
 * Contract for agnostic reverse ingress tunnel adapters.
 * Enables Zavorth to receive incoming webhooks (WhatsApp, Slack, Telegram, custom webhooks)
 * in environments behind NAT or firewalls without manual port forwarding.
 */

export interface IngressTunnelInfo {
  readonly url: string;
  readonly provider: 'cloudflare' | 'tailscale' | 'loopback' | 'custom';
  readonly localPort: number;
  readonly isPublic: boolean;
  readonly createdAt: string;
  readonly status: 'active' | 'degraded' | 'closed';
  readonly diagnostics?: Record<string, unknown>;
}

export interface IngressTunnelOptions {
  readonly port: number;
  readonly host?: string;
  readonly preferredProvider?: 'cloudflare' | 'tailscale' | 'loopback' | 'auto';
  readonly customPublicUrl?: string;
}

export interface IIngressTunnelAdapter {
  /**
   * Starts or resolves the reverse ingress tunnel.
   */
  start(options: IngressTunnelOptions): Promise<IngressTunnelInfo>;

  /**
   * Shuts down active tunnels and frees child processes or network resources.
   */
  stop(): Promise<void>;

  /**
   * Returns current active tunnel metadata, or null if inactive.
   */
  getInfo(): IngressTunnelInfo | null;
}
