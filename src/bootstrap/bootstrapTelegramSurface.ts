import { logger } from '../logger.js';
import { loadChannelGatewayModules } from '../domain/channels/infrastructure/gateway/loadChannelGatewayModules.js';
import { resolveChannelGatewayModule } from '../domain/channels/infrastructure/gateway/ChannelGatewayModuleRegistry.js';
import type { IBotGateway } from '../domain/channels/domain/contracts/IBotGateway.js';
import type {
  BootstrapFoundation,
  BootstrapSupervisor,
} from './bootstrapTypes.js';

/**
 * Compose the primary bot surface gateway.
 *
 * Plugin-first: the gateway is constructed by the telegram transport's
 * self-registered module (transports/telegram/wiring), never imported here.
 * This file holds zero telegram imports, which is what makes deleting the
 * telegram transport folder a compile-safe operation for the whole repository.
 */
export async function startZavorthControlSurface(
  foundation: BootstrapFoundation,
  supervisor: BootstrapSupervisor,
): Promise<IBotGateway> {
  await loadChannelGatewayModules();
  const telegramModule = resolveChannelGatewayModule('telegram');
  if (!telegramModule?.createSurfaceGateway) {
    throw new Error(
      'The telegram surface gateway module is unavailable: the telegram transport self-registration did not load. Run with the transports directory present or re-scan channel modules.',
    );
  }
  const botGateway = telegramModule.createSurfaceGateway({ foundation, supervisor }) as IBotGateway;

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
