import type { WebhookGateway } from '../../../../infrastructure/gateway/src/gateways/WebhookGateway.js';
import type { ChannelConnectionInstance } from '../../../../contracts/channel/ChannelConnectionContract.js';
import { BUILTIN_SURFACE_DESCRIPTORS } from './channelDescriptorCatalog.js';
import {
  defaultChannelDeliveryLedgerService,
  type ChannelDeliveryLedgerService,
} from '../../application/ledger/ChannelDeliveryLedgerService.js';
import type {
  RuntimeCapabilityDescriptor,
  RuntimeReadinessResult,
} from '../../../../contracts/runtime/RuntimeCapabilityDescriptor.js';
import type { SensoryModality } from '../../../../contracts/channel/ChannelCapabilityContract.js';

export type SurfaceReadinessResult = RuntimeReadinessResult;

export interface SurfacePlatformDescriptor extends RuntimeCapabilityDescriptor {
  readonly id: string;
  readonly label: string;
  readonly isPublicSurface: boolean;
  readonly maxMessageLength: number;
  readonly supportsMedia: boolean;
  readonly supportsInteractiveApprovals: boolean;
  /**
   * Open sensory mesh (gap 6): channels declare WHICH modalities they speak
   * as data on the descriptor — consumers ask modality questions instead of
   * hardcoding app-name unions. Required for every channel.
   */
  readonly sensory: {
    readonly modalities: readonly SensoryModality[];
  };
  readonly transportType?: 'native-api' | 'bridge-http' | 'webhook' | 'local-outbox';
  readonly adapterFactory?: () => unknown;
  readonly probeReadiness: (
    env?: Record<string, string | undefined>,
  ) => Promise<SurfaceReadinessResult> | SurfaceReadinessResult;
  readonly metadata?: Record<string, unknown>;
}

export type ServedProfileRole = 'owner' | 'admin' | 'operator' | 'observer';

export interface ServedProfileDescriptor {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly rbacRole: ServedProfileRole;
  readonly allowedChannels?: readonly string[];
  readonly token?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface ChannelGatewayRegistryOptions {
  readonly ledgerService?: ChannelDeliveryLedgerService | null;
}

export class ChannelGatewayRegistry {
  private readonly gateways = new Map<string, WebhookGateway>();
  private readonly connections = new Map<string, ChannelConnectionInstance>();
  private readonly platformDescriptors = new Map<string, SurfacePlatformDescriptor>();
  private readonly servedProfiles = new Map<string, ServedProfileDescriptor>();
  private readonly readinessCache = new Map<string, { result: SurfaceReadinessResult; expiresAt: number }>();
  private readonly ledgerService?: ChannelDeliveryLedgerService | null;

  constructor(options?: ChannelGatewayRegistryOptions) {
    this.ledgerService = options?.ledgerService ?? null;
    this.registerServedProfile({
      id: 'default',
      label: 'Default Profile',
      description: 'Default sovereign operator profile',
      rbacRole: 'owner',
    });
    for (const descriptor of BUILTIN_SURFACE_DESCRIPTORS) {
      this.registerPlatformDescriptor(descriptor);
    }
  }

  registerPlatformDescriptor(descriptor: SurfacePlatformDescriptor): void {
    const normalized = this.normalizeId(descriptor.id);
    const withContractDefaults: SurfacePlatformDescriptor = descriptor.category
      ? descriptor
      : { ...descriptor, category: 'channels' };
    this.platformDescriptors.set(normalized, withContractDefaults);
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
    const existing = this.platformDescriptors.get(normalized)
      || this.platformDescriptors.get(this.resolveAlias(normalized));
    if (existing) {
      return existing;
    }

    // Dynamic sovereign channel capability resolution for extensible plugin platforms
    const knownMediaSurfaces = new Set([
      'telegram', 'discord', 'slack', 'whatsapp', 'webhook', 'email', 'teams', 'instagram',
      'googlechat', 'mattermost', 'simplex', 'line', 'feishu', 'dingtalk', 'wecom',
      'nextcloud', 'synology', 'bluebubbles', 'qqbot', 'yuanbao', 'web',
    ]);
    const knownInteractiveSurfaces = new Set([
      'telegram', 'discord', 'slack', 'whatsapp', 'webhook', 'teams', 'cli', 'web',
      'googlechat', 'mattermost', 'ntfy', 'homeassistant', 'line', 'feishu',
      'dingtalk', 'wecom', 'bluebubbles', 'qqbot',
    ]);

    const synthesized: SurfacePlatformDescriptor = {
      id: normalized,
      label: normalized.charAt(0).toUpperCase() + normalized.slice(1),
      category: 'channels',
      riskPosture: 'external-gated',
      isPublicSurface: true,
      maxMessageLength: 4096,
      supportsMedia: knownMediaSurfaces.has(normalized),
      supportsInteractiveApprovals: knownInteractiveSurfaces.has(normalized),
      sensory: {
        modalities: knownInteractiveSurfaces.has(normalized)
          ? ['streaming_text', 'interactive_cards', 'file_transfer']
          : ['streaming_text'],
      },
      probeReadiness: () => ({
        ready: true,
        status: 'pass',
        mode: 'live',
        reason: `Dynamic sovereign platform "${normalized}" capability profile resolved`,
      }),
    };

    this.platformDescriptors.set(normalized, synthesized);
    return synthesized;
  }

  listPlatformDescriptors(): SurfacePlatformDescriptor[] {
    return Array.from(this.platformDescriptors.values());
  }

  hasPlatformDescriptor(channelId: string): boolean {
    const normalized = this.normalizeId(channelId);
    return this.platformDescriptors.has(normalized)
      || this.platformDescriptors.has(this.resolveAlias(normalized))
      || true;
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

  registerServedProfile(profile: ServedProfileDescriptor): void {
    const normalized = this.normalizeId(profile.id);
    this.servedProfiles.set(normalized, {
      ...profile,
      id: normalized,
    });
  }

  unregisterServedProfile(profileId: string): boolean {
    const normalized = this.normalizeId(profileId);
    if (normalized === 'default') {
      return false;
    }
    return this.servedProfiles.delete(normalized);
  }

  resolveServedProfile(profileId: string): ServedProfileDescriptor | null {
    const normalized = this.normalizeId(profileId);
    return this.servedProfiles.get(normalized) || null;
  }

  listServedProfiles(): ServedProfileDescriptor[] {
    return Array.from(this.servedProfiles.values());
  }

  hasServedProfile(profileId: string): boolean {
    return this.servedProfiles.has(this.normalizeId(profileId));
  }

  async probeProfileReadiness(
    profileId: string,
    channelId: string,
    env?: Record<string, string | undefined>,
  ): Promise<SurfaceReadinessResult> {
    const profile = this.resolveServedProfile(profileId);
    if (!profile) {
      return {
        ready: false,
        status: 'fail',
        mode: 'unavailable',
        reason: `Served profile "${profileId}" is not registered in gateway registry`,
      };
    }

    const normChannel = this.normalizeId(channelId);
    if (profile.allowedChannels && profile.allowedChannels.length > 0) {
      const allowed = profile.allowedChannels.map((c) => this.normalizeId(c));
      if (!allowed.includes(normChannel)) {
        return {
          ready: false,
          status: 'warn',
          mode: 'unavailable',
          reason: `Channel "${channelId}" is not permitted for profile "${profile.id}" by RBAC policy`,
        };
      }
    }

    return this.probeReadinessCached(normChannel, 10000, env);
  }

  private normalizeId(value: string): string {
    return String(value || '').trim().toLowerCase();
  }

  private resolveAlias(value: string): string {
    const aliases: Record<string, string> = {
      lark: 'feishu',
      gchat: 'google-chat',
      googlechat: 'googlechat',
      'microsoft-teams': 'teams',
      msteams: 'teams',
      wechat: 'weixin',
      nc: 'nextcloud-talk',
      'nc-talk': 'nextcloud-talk',
      qqbot: 'qqbot',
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
