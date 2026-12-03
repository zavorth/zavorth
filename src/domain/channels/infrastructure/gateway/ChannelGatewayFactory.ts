import { GatewayEventBus } from '../../../../infrastructure/gateway/src/gateways/events/GatewayEventBus.js';
import { ChannelPolicyManager } from '../../../../domain/channels/application/policies/ChannelPolicyManager.js';
import { SecurityAuditLogger } from '../../../../domain/security/application/services/SecurityAuditLogger.js';
import { LogRepository } from '../../../../shared/infrastructure/storage/LogRepository.js';
import type { WebhookGateway, WebhookGatewayOptions } from '../../../../infrastructure/gateway/src/gateways/WebhookGateway.js';
import { ChannelGatewayRegistry } from './ChannelGatewayRegistry.js';
import { logger } from '../../../../logger.js';
import { applyLiveGatewayWebhookCompat } from '../../../../infrastructure/gateway/src/gateways/liveGatewayWebhookCompat.js';
import { getChannelPluginRegistry } from './ChannelPluginRegistry.js';
import { normalizeChannelId } from '../../../../domain/channels/domain/normalizeChannelId.js';

/**
 * ChannelGatewayFactory (P8/S2 ÔÇö Door 1 fully extinguished).
 *
 * The factory holds ZERO channel-class imports and ZERO static channel
 * manifest: every gateway resolves exclusively through the unified channel
 * plugin registry, which the scan loader populated from the plugin packages.
 * Deleting any plugin folder removes that channel from every factory result
 * at the next scan, with zero compile-time impact anywhere in the repository.
 */
export class ChannelGatewayFactory {
  /** Construct one gateway by channel id through the unified plugin registry. */
  static createGateway(channelId: string, options?: Partial<WebhookGatewayOptions>): WebhookGateway | null {
    const normalized = normalizeChannelId(channelId);
    const registry = getChannelPluginRegistry();
    const registration = registry.resolveChannelPlugin(normalized);
    if (!registration) {
      return null;
    }
    // Fail-closed: when the declarative catalog explicitly disables a plugin,
    // it must not serve a gateway. Absence of a catalog entry is the
    // pre-catalog/auto-discovery state and keeps the legacy behavior.
    if (registry.hasChannelPluginCatalogEntry(normalized) && !registration.enabled) {
      return null;
    }
    const baseOptions = ChannelGatewayFactory.buildBaseOptions(options);
    const gateway = registration.module.createGateway(baseOptions) as unknown as Record<string, unknown>;
    ChannelGatewayFactory.enrichLiveGateway(gateway, registration.id, baseOptions);
    return gateway as unknown as WebhookGateway;
  }

  /** Construct every registered plugin gateway (catalog-unaware legacy sweep). */
  static createAll(options?: Partial<WebhookGatewayOptions>): ChannelGatewayRegistry {
    const registry = new ChannelGatewayRegistry();
    const baseOptions = ChannelGatewayFactory.buildBaseOptions(options);

    for (const registration of getChannelPluginRegistry().listChannelPlugins()) {
      try {
        const gateway = registration.module.createGateway(baseOptions) as unknown as Record<string, unknown>;
        ChannelGatewayFactory.enrichLiveGateway(gateway, registration.id, baseOptions);
        registry.registerGateway(gateway as never);
        if (registration.module.descriptor) {
          registry.registerPlatformDescriptor(registration.module.descriptor);
        }
      } catch (error: unknown) {
        logger.warn(`[ChannelGatewayFactory] creation failed for "${registration.id}"`, error);
      }
    }

    return registry;
  }

  /** Construct only gateways whose plugins report a configured transport. */
  static createConfigured(options?: Partial<WebhookGatewayOptions>): ChannelGatewayRegistry {
    const registry = new ChannelGatewayRegistry();
    const baseOptions = ChannelGatewayFactory.buildBaseOptions(options);

    for (const registration of getChannelPluginRegistry().listChannelPlugins()) {
      if (!registration.configured) continue;
      try {
        const gateway = registration.module.createGateway(baseOptions) as unknown as Record<string, unknown>;
        ChannelGatewayFactory.enrichLiveGateway(gateway, registration.id, baseOptions);
        registry.registerGateway(gateway as never);
        if (registration.module.descriptor) {
          registry.registerPlatformDescriptor(registration.module.descriptor);
        }
      } catch (error: unknown) {
        logger.warn(`[ChannelGatewayFactory] creation failed for "${registration.id}"`, error);
      }
    }

    return registry;
  }

  static listSupportedChannelIds(): string[] {
    return getChannelPluginRegistry().listChannelPlugins().map((registration) => registration.id);
  }

  private static enrichLiveGateway(
    gateway: Record<string, unknown>,
    channelId: string,
    options: WebhookGatewayOptions,
  ): void {
    if (options.fetchImpl) {
      gateway.fetchImpl = options.fetchImpl;
    }
    if (options.outboxDir) {
      gateway.outboxDir = options.outboxDir;
    }
    if (options.statusFile) {
      gateway.statusFile = options.statusFile;
    }
    applyLiveGatewayWebhookCompat(gateway, channelId as never);
  }

  private static buildBaseOptions(overrides?: Partial<WebhookGatewayOptions>): WebhookGatewayOptions {
    return {
      eventBus: overrides?.eventBus || new GatewayEventBus(),
      policyManager: overrides?.policyManager || new ChannelPolicyManager(),
      auditLogger: overrides?.auditLogger || new SecurityAuditLogger(overrides?.logRepo || new LogRepository()),
      logRepo: overrides?.logRepo,
      now: overrides?.now,
      ...(overrides || {}),
    } as WebhookGatewayOptions;
  }
}
