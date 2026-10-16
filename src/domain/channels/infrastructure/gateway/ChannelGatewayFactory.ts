/**
 * Channel gateway factory (plugin-first, Door-1 extinct).
 *
 * This file holds ZERO compile-time imports of concrete channels. Gateways
 * come exclusively from the ChannelGatewayModuleRegistry, populated by the
 * scan-based loader (per-transport register modules) and by disk plugin
 * registration flows. Deleting any transport folder removes its channel from
 * the next scan without breaking compilation anywhere in the repository.
 */

import { PLATFORM_KEYS } from '../../../../contracts/core/PlatformContract.js';
import { GatewayEventBus } from '../../../../gateways/events/GatewayEventBus.js';
import { ChannelPolicyManager } from '../../../../channels/policies/ChannelPolicyManager.js';
import { normalizeChannelId } from '../../../../channels/normalizeChannelId.js';
import { SecurityAuditLogger } from '../../../../domain/security/application/services/SecurityAuditLogger.js';
import { LogRepository } from '../../../../storage/LogRepository.js';
import type { WebhookGateway, WebhookGatewayOptions } from '../../../../gateways/WebhookGateway.js';
import { ChannelGatewayRegistry } from '../../../../gateways/ChannelGatewayRegistry.js';
import {
  listChannelGatewayModules,
  listChannelGatewayModuleIds,
  resolveChannelGatewayModule,
  type IChannelGatewayModule,
} from './ChannelGatewayModuleRegistry.js';
import { logger } from '../../../../logger.js';
import { applyLiveGatewayWebhookCompat } from '../../../../gateways/liveGatewayWebhookCompat.js';

function buildOrderIndex(keys: readonly string[]): Map<string, number> {
  return new Map(keys.map((key, index) => [key, index]));
}

const PLATFORM_ORDER = buildOrderIndex(PLATFORM_KEYS);

function orderedModules(): readonly IChannelGatewayModule[] {
  return [...listChannelGatewayModules()].sort(
    (left, right) =>
      (PLATFORM_ORDER.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
      (PLATFORM_ORDER.get(right.id) ?? Number.MAX_SAFE_INTEGER),
  );
}

function warnUnregisteredPlatforms(): void {
  const registered = new Set(listChannelGatewayModuleIds());
  const unregistered = PLATFORM_KEYS.find((key) => !registered.has(key));
  if (unregistered) {
    logger.warn(
      `[ChannelGatewayFactory] platform "${unregistered}" is declared in PLATFORM_KEYS but has no registered gateway module; it will appear once its transport self-registers.`,
    );
  }
}

export class ChannelGatewayFactory {
  static createFromId(channelId: string, options?: Partial<WebhookGatewayOptions>): WebhookGateway | null {
    const normalized = normalizeChannelId(channelId);
    const module =
      resolveChannelGatewayModule(normalized) ??
      resolveChannelGatewayModule(String(channelId || '').trim().toLowerCase());
    if (!module) {
      return null;
    }
    const baseOptions = ChannelGatewayFactory.buildBaseOptions(options);
    const gateway = module.createGateway(baseOptions) as unknown as Record<string, unknown>;
    ChannelGatewayFactory.enrichLiveGateway(gateway, module.id, baseOptions);
    return gateway as unknown as WebhookGateway;
  }

  static createAll(options?: Partial<WebhookGatewayOptions>): ChannelGatewayRegistry {
    const registry = new ChannelGatewayRegistry();
    const baseOptions = ChannelGatewayFactory.buildBaseOptions(options);
    warnUnregisteredPlatforms();

    for (const module of orderedModules()) {
      try {
        const gateway = module.createGateway(baseOptions) as unknown as Record<string, unknown>;
        ChannelGatewayFactory.enrichLiveGateway(gateway, module.id, baseOptions);
        registry.registerGateway(gateway as never);
        if (module.descriptor) {
          registry.registerPlatformDescriptor(module.descriptor);
        }
      } catch (error: unknown) {
        // Gateway construction failed; isolate the channel and continue.
        logger.warn(`[ChannelGatewayFactory] creation failed for "${module.id}"`, error);
      }
    }

    return registry;
  }

  static createConfigured(options?: Partial<WebhookGatewayOptions>): ChannelGatewayRegistry {
    const registry = new ChannelGatewayRegistry();
    const baseOptions = ChannelGatewayFactory.buildBaseOptions(options);
    warnUnregisteredPlatforms();

    for (const module of orderedModules()) {
      if (!module.isConfigured()) {
        continue;
      }
      try {
        const gateway = module.createGateway(baseOptions) as unknown as Record<string, unknown>;
        ChannelGatewayFactory.enrichLiveGateway(gateway, module.id, baseOptions);
        registry.registerGateway(gateway as never);
        if (module.descriptor) {
          registry.registerPlatformDescriptor(module.descriptor);
        }
      } catch (error: unknown) {
        logger.warn(`[ChannelGatewayFactory] creation failed for "${module.id}"`, error);
      }
    }

    return registry;
  }

  static listSupportedChannelIds(): string[] {
    return [...listChannelGatewayModuleIds()];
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
      outboxDir: overrides?.outboxDir,
      statusFile: overrides?.statusFile,
      fetchImpl: overrides?.fetchImpl,
    };
  }
}
