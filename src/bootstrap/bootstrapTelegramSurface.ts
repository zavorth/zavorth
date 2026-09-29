import { config } from '../config/index.js';
import { BotGateway } from '../gateways/channels/telegram/BotGateway.js';
import type {
  BootstrapFoundation,
  BootstrapSupervisor,
} from './bootstrapTypes.js';
import { logger } from '../logger.js';
import { getSystemLifecycleBus } from '../services/lifecycle/SystemLifecycleBus.js';

export async function startZavorthControlSurface(
  foundation: BootstrapFoundation,
  supervisor: BootstrapSupervisor,
): Promise<BotGateway> {
  const botGateway = new BotGateway(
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
  );

  supervisor.updateProgress('web-surface');
  logger.info('[BOOT] web-surface');
  try {
    await botGateway.startZavorthControlSurface();
  } catch (error: unknown) {
    const degradedMessage = `Telegram control surface failed to start on boot: ${describeError(error)}`;
    foundation.capabilityLifecycleService.markCapabilityState('telegram', 'degraded', degradedMessage);
    void getSystemLifecycleBus().publish('capability:state', {
      capabilityId: 'telegram',
      category: 'channels',
      label: 'Telegram',
      state: 'degraded',
      detail: degradedMessage,
    });
    throw error;
  }
  logger.info('[BOOT] web-surface-ready');
  const controlSurfaceStarted = botGateway.isStarted();
  if (!controlSurfaceStarted) {
    const degradedMessage = 'Telegram control surface start resolved but the gateway reports not started.';
    foundation.capabilityLifecycleService.markCapabilityState('telegram', 'degraded', degradedMessage);
    void getSystemLifecycleBus().publish('capability:state', {
      capabilityId: 'telegram',
      category: 'channels',
      label: 'Telegram',
      state: 'degraded',
      detail: degradedMessage,
    });
    return botGateway;
  }
  const activeMessage = 'Telegram control surface gateway active on boot.';
  foundation.capabilityLifecycleService.markCapabilityState('telegram', 'active', activeMessage);
  void getSystemLifecycleBus().publish('capability:state', {
    capabilityId: 'telegram',
    category: 'channels',
    label: 'Telegram',
    state: 'active',
    detail: 'control surface reports started',
  });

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
