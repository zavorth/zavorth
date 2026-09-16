import type { WebhookGateway } from './WebhookGateway.js';
import type { ChannelConnectionInstance } from '../contracts/channel/ChannelConnectionContract.js';
import { registerBuiltinChannelDescriptors } from './channels/registerBuiltinChannels.js';
import {
  defaultChannelDeliveryLedgerService,
  type ChannelDeliveryLedgerService,
} from '../channels/ledger/ChannelDeliveryLedgerService.js';

export interface SurfaceReadinessResult {
  readonly ready: boolean;
  readonly reason?: string;
  readonly status: 'pass' | 'warn' | 'fail';
  readonly mode?: 'live' | 'degraded' | 'unavailable' | 'outbox-ready';
  readonly evidence?: string[];
  readonly fixCommand?: string | null;
}

export interface SurfacePlatformDescriptor {
  readonly id: string;
  readonly label: string;
  readonly isPublicSurface: boolean;
  readonly maxMessageLength: number;
  readonly supportsMedia: boolean;
  readonly supportsInteractiveApprovals: boolean;
  readonly transportType?: 'native-api' | 'bridge-http' | 'webhook' | 'local-outbox';
  readonly adapterFactory?: () => unknown;
  readonly probeReadiness: (
    env?: Record<string, string | undefined>,
  ) => Promise<SurfaceReadinessResult> | SurfaceReadinessResult;
  readonly metadata?: Record<string, unknown>;
}

export interface ChannelGatewayRegistryOptions {
  readonly ledgerService?: ChannelDeliveryLedgerService | null;
}

export class ChannelGatewayRegistry {
  private readonly gateways = new Map<string, WebhookGateway>();
  private readonly connections = new Map<string, ChannelConnectionInstance>();
  private readonly platformDescriptors = new Map<string, SurfacePlatformDescriptor>();
  private readonly readinessCache = new Map<string, { result: SurfaceReadinessResult; expiresAt: number }>();
  private readonly ledgerService?: ChannelDeliveryLedgerService | null;

  constructor(options?: ChannelGatewayRegistryOptions) {
    this.ledgerService = options?.ledgerService ?? null;
    registerBuiltinChannelDescriptors(this);
  }

  registerPlatformDescriptor(descriptor: SurfacePlatformDescriptor): void {
    const normalized = this.normalizeId(descriptor.id);
    this.platformDescriptors.set(normalized, descriptor);
    this.readinessCache.delete(normalized);
  }

  unregisterPlatformDescriptor(channelId: string): boolean {
    const normalized = this.normalizeId(channelId);
    const existing = this.platformDescriptors.get(normalized);
    if (!existing) {
      return false;
    }
    this.platformDescriptors.delete(normalized);
    this.readinessCache.delete(normalized);

    const ledger = this.ledgerService ?? defaultChannelDeliveryLedgerService;
    ledger.record({
      channel: normalized,
      status: 'failed',
      reason: `Platform descriptor "${normalized}" unregistered (hot-reload)`,
      transport: 'local-outbox',
      confirmedDelivery: false,
    });
    return true;
  }

  reloadPlatformDescriptor(descriptor: SurfacePlatformDescriptor): void {
    const normalized = this.normalizeId(descriptor.id);
    this.platformDescriptors.set(normalized, descriptor);
    this.readinessCache.delete(normalized);

    const ledger = this.ledgerService ?? defaultChannelDeliveryLedgerService;
    ledger.record({
      channel: normalized,
      status: 'sent',
      reason: `Platform descriptor "${normalized}" reloaded (hot-reload)`,
      transport: 'local-outbox',
      confirmedDelivery: true,
    });
  }

  async probeReadinessCached(
    channelId: string,
    ttlMs: number = 10000,
    env?: Record<string, string | undefined>,
  ): Promise<SurfaceReadinessResult> {
    const normalized = this.normalizeId(channelId);
    const cached = this.readinessCache.get(normalized);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.result;
    }

    const descriptor = this.resolvePlatformDescriptor(normalized);
    if (!descriptor) {
      const missingResult: SurfaceReadinessResult = {
        ready: false,
        status: 'fail',
        mode: 'unavailable',
        reason: `Descriptor for channel "${channelId}" is not registered`,
      };
      return missingResult;
    }

    let result: SurfaceReadinessResult;
    try {
      result = await descriptor.probeReadiness(env);
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      result = {
        ready: false,
        status: 'fail',
        mode: 'degraded',
        reason: `Readiness probe failed: ${errorMsg}`,
      };
    }

    this.readinessCache.set(normalized, {
      result,
      expiresAt: Date.now() + Math.max(1000, ttlMs),
    });

    if (!result.ready || result.mode === 'degraded' || result.status === 'warn' || result.status === 'fail') {
      const ledger = this.ledgerService ?? defaultChannelDeliveryLedgerService;
      ledger.record({
        channel: normalized,
        status: 'failed',
        reason: `Readiness degraded: ${result.reason || result.mode}`,
        transport: 'local-outbox',
        confirmedDelivery: false,
      });
    }

    return result;
  }

  resolvePlatformDescriptor(channelId: string): SurfacePlatformDescriptor | null {
    const normalized = this.normalizeId(channelId);
    return this.platformDescriptors.get(normalized)
      || this.platformDescriptors.get(this.resolveAlias(normalized))
      || null;
  }

  listPlatformDescriptors(): SurfacePlatformDescriptor[] {
    return Array.from(this.platformDescriptors.values());
  }

  hasPlatformDescriptor(channelId: string): boolean {
    const normalized = this.normalizeId(channelId);
    return this.platformDescriptors.has(normalized) || this.platformDescriptors.has(this.resolveAlias(normalized));
  }

  isPublicSurface(surfaceId: string): boolean {
    const descriptor = this.resolvePlatformDescriptor(surfaceId);
    if (descriptor) {
      return descriptor.isPublicSurface;
    }
    return false;
  }

  registerGateway(gateway: WebhookGateway): void {
    this.gateways.set(this.normalizeId(gateway.id), gateway);
  }

  resolveGateway(channelId: string): WebhookGateway | null {
    const normalized = this.normalizeId(channelId);
    return this.gateways.get(normalized)
      || this.gateways.get(this.resolveAlias(normalized))
      || null;
  }

  listGateways(): WebhookGateway[] {
    return Array.from(this.gateways.values());
  }

  hasGateway(channelId: string): boolean {
    const normalized = this.normalizeId(channelId);
    return this.gateways.has(normalized) || this.gateways.has(this.resolveAlias(normalized));
  }

  get size(): number {
    return this.gateways.size;
  }

  registerConnection(connection: ChannelConnectionInstance): void {
    this.connections.set(this.normalizeId(connection.connectionId), connection);
  }

  resolveConnection(connectionId: string): ChannelConnectionInstance | null {
    return this.connections.get(this.normalizeId(connectionId)) || null;
  }

  listConnections(channelId?: string): ChannelConnectionInstance[] {
    const all = Array.from(this.connections.values());
    if (!channelId) {
      return all;
    }
    const normalizedChannelId = this.normalizeId(channelId);
    return all.filter((c) => this.normalizeId(c.channelId) === normalizedChannelId);
  }

  removeConnection(connectionId: string): boolean {
    return this.connections.delete(this.normalizeId(connectionId));
  }

  hasConnection(connectionId: string): boolean {
    return this.connections.has(this.normalizeId(connectionId));
  }

  get connectionCount(): number {
    return this.connections.size;
  }

  private normalizeId(value: string): string {
    return String(value || '').trim().toLowerCase();
  }

  private resolveAlias(value: string): string {
    const aliases: Record<string, string> = {
      lark: 'feishu',
      gchat: 'google-chat',
      googlechat: 'google-chat',
      'microsoft-teams': 'teams',
      msteams: 'teams',
      wechat: 'weixin',
      nc: 'nextcloud-talk',
      'nc-talk': 'nextcloud-talk',
      qqbot: 'qq',
      zlu: 'zalo',
      yb: 'yuanbao',
      'tencent-yuanbao': 'yuanbao',
      qywx: 'wecom',
      wework: 'wecom',
    };
    return aliases[value] || value;
  }
}

export const defaultChannelGatewayRegistry = new ChannelGatewayRegistry();
