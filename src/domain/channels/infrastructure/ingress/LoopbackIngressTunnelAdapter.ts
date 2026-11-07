import type { IIngressTunnelAdapter, IngressTunnelInfo, IngressTunnelOptions } from './IIngressTunnelAdapter.js';

/**
 * Default loopback adapter for local testing and internal private network setups.
 */
export class LoopbackIngressTunnelAdapter implements IIngressTunnelAdapter {
  private activeInfo: IngressTunnelInfo | null = null;

  public async start(options: IngressTunnelOptions): Promise<IngressTunnelInfo> {
    const host = options.host ?? '127.0.0.1';
    const port = options.port;
    const url = options.customPublicUrl ?? `http://${host}:${port}`;

    this.activeInfo = {
      url,
      provider: options.customPublicUrl ? 'custom' : 'loopback',
      localPort: port,
      isPublic: Boolean(options.customPublicUrl),
      createdAt: new Date().toISOString(),
      status: 'active',
      diagnostics: {
        host,
        port,
        mode: options.customPublicUrl ? 'explicit_custom_url' : 'local_loopback',
      },
    };

    return this.activeInfo;
  }

  public async stop(): Promise<void> {
    if (this.activeInfo) {
      this.activeInfo = {
        ...this.activeInfo,
        status: 'closed',
      };
    }
  }

  public getInfo(): IngressTunnelInfo | null {
    return this.activeInfo;
  }
}
