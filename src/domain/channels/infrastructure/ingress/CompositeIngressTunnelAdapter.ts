import type { IIngressTunnelAdapter, IngressTunnelInfo, IngressTunnelOptions } from './IIngressTunnelAdapter.js';
import { LoopbackIngressTunnelAdapter } from './LoopbackIngressTunnelAdapter.js';
import { CloudflareQuickTunnelAdapter } from './CloudflareQuickTunnelAdapter.js';
import { logger } from '../../../../logger.js';

export interface CompositeIngressTunnelAdapterOptions {
  cloudflareAdapter?: IIngressTunnelAdapter;
  loopbackAdapter?: IIngressTunnelAdapter;
}

/**
 * Universal composite ingress tunnel orchestrator.
 * Dynamically provisions ephemeral public ingress if available, with graceful
 * zero-crash degradation to loopback or custom gateway endpoints.
 */
export class CompositeIngressTunnelAdapter implements IIngressTunnelAdapter {
  private readonly cloudflareAdapter: IIngressTunnelAdapter;
  private readonly loopbackAdapter: IIngressTunnelAdapter;
  private activeAdapter: IIngressTunnelAdapter | null = null;

  constructor(options: CompositeIngressTunnelAdapterOptions = {}) {
    this.cloudflareAdapter = options.cloudflareAdapter ?? new CloudflareQuickTunnelAdapter();
    this.loopbackAdapter = options.loopbackAdapter ?? new LoopbackIngressTunnelAdapter();
  }

  public async start(options: IngressTunnelOptions): Promise<IngressTunnelInfo> {
    await this.stop();

    if (options.customPublicUrl) {
      this.activeAdapter = this.loopbackAdapter;
      return this.loopbackAdapter.start(options);
    }

    const preferred = options.preferredProvider ?? 'auto';

    if (preferred === 'loopback') {
      this.activeAdapter = this.loopbackAdapter;
      return this.loopbackAdapter.start(options);
    }

    // Try Cloudflare Quick Tunnel
    try {
      this.activeAdapter = this.cloudflareAdapter;
      return await this.cloudflareAdapter.start(options);
    } catch (cfErr: unknown) {
      const reason = cfErr instanceof Error ? cfErr.message : String(cfErr);
      logger.warn('[CompositeIngressTunnel] Public cloudflared tunnel unavailable, degrading to loopback', {
        reason,
      });

      this.activeAdapter = this.loopbackAdapter;
      const loopbackInfo = await this.loopbackAdapter.start(options);
      return {
        ...loopbackInfo,
        diagnostics: {
          ...loopbackInfo.diagnostics,
          publicTunnelAttemptFailed: true,
          fallbackReason: reason,
        },
      };
    }
  }

  public async stop(): Promise<void> {
    if (this.activeAdapter) {
      await this.activeAdapter.stop();
      this.activeAdapter = null;
    }
  }

  public getInfo(): IngressTunnelInfo | null {
    return this.activeAdapter ? this.activeAdapter.getInfo() : null;
  }
}
