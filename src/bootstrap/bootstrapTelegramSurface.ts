import { envBoolean } from '@zavorth/config/runtimeEnv';
import { logger } from '../logger.js';
import { loadChannelGatewayModules } from '../domain/channels/infrastructure/gateway/loadChannelGatewayModules.js';
import { getChannelPluginRegistry } from '../domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import type { IBotGateway } from '../domain/channels/domain/contracts/IBotGateway.js';
import type {
  BootstrapFoundation,
  BootstrapSupervisor,
} from './bootstrapTypes.js';
import { CHANNEL_IDS } from '../domain/channels/catalog/ChannelIdentifiers.js';

/**
 * Compose the primary bot surface gateway.
 *
 * Plugin-first: the gateway is constructed by the telegram plugin's
 * self-registered module, never imported here. This file holds zero
 * telegram imports, which is what makes deleting the telegram plugin
 * folder a compile-safe operation for the whole repository.
 */
export async function startZavorthControlSurface(
  foundation: BootstrapFoundation,
  supervisor: BootstrapSupervisor,
): Promise<IBotGateway> {
  if (envBoolean('ZAVORTH_FAST_BOOT')) {
    await loadChannelGatewayModules({ onlyIds: [CHANNEL_IDS.telegram] });
  } else {
    await loadChannelGatewayModules();
  }
  const telegramRegistration = getChannelPluginRegistry().resolveChannelPlugin(CHANNEL_IDS.telegram);
  if (!telegramRegistration?.module.createSurfaceGateway) {
    throw new Error(
      'The telegram surface gateway module is unavailable: the telegram plugin self-registration did not load. Run with the plugins directory present or re-scan channel modules.',
    );
  }
  const botGateway = telegramRegistration.module.createSurfaceGateway({ foundation, supervisor }) as IBotGateway;

  supervisor.updateProgress('web-surface');
  logger.info('[BOOT] web-surface');

  setTimeout(() => {
    void foundation.configVersioningService.snapshot('bootstrap').catch((error: unknown) => {
      foundation.logRepo.log('warn', 'ConfigVersioning', `Failed to register bootstrap snapshot: ${describeError(error)}`);
    });
  }, 1_000).unref();

  return botGateway;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
