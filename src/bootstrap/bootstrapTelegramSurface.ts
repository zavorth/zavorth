import { config } from '../config/index.js';
import type { BotGateway } from '../domain/channels/infrastructure/transports/telegram/BotGateway.js';
import { TelegramChannelGateway } from './telegramChannelWiring.js';
import type {
  BootstrapFoundation,
  BootstrapSupervisor,
} from './bootstrapTypes.js';
import { logger } from '../logger.js';

export async function startZavorthControlSurface(
  foundation: BootstrapFoundation,
  supervisor: BootstrapSupervisor,
): Promise<BotGateway> {
  // Phase C4.1: the canonical TelegramChannel is the official Telegram
  // channel. TelegramChannelGateway is a BotGateway-compatible facade whose
  // telegram lifecycle is owned by the canonical channel; the legacy
  // BotGateway surface spine is preserved as the facade's implementation
  // detail (not deleted).
  const botGateway = new TelegramChannelGateway(
    config.telegramBotToken,
    foundation.taskManager,
    foundation.logRepo,
    foundation.runtimeComposition,
    {
      runtimeProfileService: foundation.runtimeProfileService,
      contextEngine: foundation.contextEngine,
      legacyUnifiedGateway: foundation.legacyUnifiedGateway,
      agentGateway: foundation.agentGateway,
      capabilityLifecycleService: foundation.capabilityLifecycleService,
      mcpRuntimeService: foundation.mcpRuntime,
      mcpCapabilityControlPlaneService: foundation.mcpCapabilityControlPlaneService,
    },
    foundation,
  );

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
