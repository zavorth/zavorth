import { DomainRegistry } from '../../../../../bootstrap/DomainRegistry.js';
import { GatewayFacade } from '../../../../../domain/channels/GatewayFacade.js';
import { logger } from '../../../../../logger.js';
import type { GatewayChannelAdapter } from '../../../../../domain/channels/infrastructure/gateway/GatewayChannelAdapter.js';
import { GatewayEventBus } from '../events/GatewayEventBus.js';
import {
  getChannelMessageLimitDirectory,
} from '../../../../../domain/channels/application/formatting/ChannelMessageLimitDirectory.js';
import {
  getChannelCapabilitiesService,
} from '../../../../../domain/channels/application/capabilities/ZavorthChannelCapabilitiesService.js';
import { GatewaySessionRouter } from '../session-routing/GatewaySessionRouter.js';
import { GatewayLifecycle } from './GatewayLifecycle.js';
import { attachSystemLifecycleGatewayBridge } from '../events/lifecycleGatewayBridge.js';

export type GatewayRuntimeOptions = {
  domains?: DomainRegistry;
};

export type GatewayRuntimeSnapshot = {
  lifecycle: {
    state: string;
    uptime: number;
  };
  channels: {
    total: number;
    ids: string[];
  };
  sessions: {
    total: number;
  };
  domains: {
    total: number;
    initialized: number;
    pending: number;
  };
};

export class GatewayRuntime {
  public events: GatewayEventBus;
  public lifecycle: GatewayLifecycle;
  public router: GatewaySessionRouter;
  public readonly domains: DomainRegistry;

  private readonly channels: Map<string, GatewayChannelAdapter> = new Map();

  constructor(options: GatewayRuntimeOptions = {}) {
    this.events = new GatewayEventBus();
    attachSystemLifecycleGatewayBridge(this.events);
    this.lifecycle = new GatewayLifecycle(this.events);
    this.router = new GatewaySessionRouter(this.events);
    this.domains = options.domains || new DomainRegistry({
      gatewayFacade: new GatewayFacade({
        gatewayRuntime: this,
      }),
    });
  }

  public async registerChannel(adapter: GatewayChannelAdapter): Promise<void> {
    if (this.channels.has(adapter.id)) {
      throw new Error(`Channel ${adapter.id} already registered`);
    }

    this.channels.set(adapter.id, adapter);
    await adapter.initialize();

    const limitDirectory = getChannelMessageLimitDirectory();
    limitDirectory.recordDeclaredLimit(adapter.id, adapter.messageCharLimit);
    if (typeof adapter.negotiateMessageCharLimit === 'function') {
      try {
        const negotiated = await adapter.negotiateMessageCharLimit();
        limitDirectory.recordNegotiatedLimit(adapter.id, negotiated);
      } catch (error: unknown) {
        logger.warn(
          `[GatewayRuntime] Message char-limit negotiation failed for channel ${adapter.id}; keeping declared limit.`,
          error,
        );
        limitDirectory.recordNegotiatedLimit(adapter.id, null);
      }
    }

    if (adapter.capabilities) {
      const capsService = getChannelCapabilitiesService();
      const existing = capsService.get(adapter.id);
      capsService.register({
        ...existing,
        ...adapter.capabilities,
        id: adapter.id,
        label: adapter.name || existing.label,
        maxMessageLength: adapter.messageCharLimit ?? adapter.capabilities.maxMessageLength ?? existing.maxMessageLength,
      });
    }

    await this.events.emit({
      type: 'channel_registered',
      channelId: adapter.id,
    });
  }

  public async start(): Promise<void> {
    await this.lifecycle.transitionTo('core_ready');
    await this.domains.initializeAll();
    await this.lifecycle.transitionTo('surface_ready');
    await this.lifecycle.transitionTo('channel_ready');
  }

  public async stop(): Promise<void> {
    await this.lifecycle.transitionTo('shutdown');

    for (const channel of this.channels.values()) {
      await channel.shutdown();
    }
  }

  public getChannel(id: string): GatewayChannelAdapter | undefined {
    return this.channels.get(id);
  }

  public listChannels(): GatewayChannelAdapter[] {
    return Array.from(this.channels.values());
  }

  public buildCoreSnapshot(): {
    lifecycle: {
      state: string;
      uptime: number;
    };
    channels: {
      total: number;
      ids: string[];
    };
    sessions: {
      total: number;
    };
  } {
    return {
      lifecycle: {
        state: this.lifecycle.getState(),
        uptime: this.lifecycle.getUptime(),
      },
      channels: {
        total: this.channels.size,
        ids: Array.from(this.channels.keys()),
      },
      sessions: {
        total: this.router.listSessions().length,
      },
    };
  }

  public buildSnapshot(): GatewayRuntimeSnapshot {
    const core = this.buildCoreSnapshot();
    const domains = this.domains.buildSummarySnapshot();

    return {
      ...core,
      domains: domains.summary,
    };
  }
}
