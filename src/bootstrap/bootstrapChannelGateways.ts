import { logger } from '../logger.js';
import type {
  BootstrapFoundation,
  BootstrapSupervisor,
  BootstrapSurfaceRuntime,
} from './bootstrapTypes.js';
import {
  buildChannelGatewayBootWiring,
  startRegisteredChannelGateways,
  type ChannelGatewayProbeSource,
  type ChannelGatewayWiring,
} from '../domain/channels/infrastructure/gateway/channelGatewayBoot.js';
import { getChannelPluginRegistry } from '../domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { getSystemLifecycleBus } from '../domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';

export async function startChannelGateways(
  foundation: BootstrapFoundation,
  surfaceRuntime: BootstrapSurfaceRuntime,
  supervisor: BootstrapSupervisor,
): Promise<void> {
  const lifecycleBus = getSystemLifecycleBus();
  const bootWiring = composeChannelBootWiring(surfaceRuntime);
  await startRegisteredChannelGateways(bootWiring, {
    profile: foundation.runtimeProfileService.getProfile(),
    updateProgress: (stage) => supervisor.updateProgress(stage),
    log: (level, source, message) => foundation.logRepo.log(level, source, message),
    shouldBootChannel: (channelId) => foundation.capabilityLifecycleService.shouldBootCapability(channelId),
    markChannelState: (channelId, state, message) =>
      foundation.capabilityLifecycleService.markCapabilityState(channelId, state, message),
    publishCapabilityState: (publication) => {
      try {
        void lifecycleBus.publish('capability:state', publication).catch((error: unknown) => {
          logger.warn('[Bootstrap] Capability lifecycle publication rejected.', {
            capabilityId: publication.capabilityId,
            state: publication.state,
            error: error instanceof Error ? error.message : String(error),
          });
        });
      } catch (error: unknown) {
        logger.warn('[Bootstrap] Capability lifecycle publication failed synchronously.', {
          capabilityId: publication.capabilityId,
          state: publication.state,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    },
  });

  const runtimeChannelSnapshot = surfaceRuntime.sharedGatewayChannelRegistry.buildSnapshot();
  logger.info('Mesh operational for channels in current runtime:');
  for (const channel of runtimeChannelSnapshot.channels) {
    logger.info(`- ${channel.id}: ${channel.readiness} (${channel.transport})`);
  }

  foundation.logRepo.log(
    'info',
    'Bootstrap',
    `Operational channel mesh: ${runtimeChannelSnapshot.summary.ready} ready, ${runtimeChannelSnapshot.summary.partial} partial, ${runtimeChannelSnapshot.summary.planned} planned, and ${runtimeChannelSnapshot.summary.disabled} disabled.`,
  );
  for (const channel of runtimeChannelSnapshot.channels) {
    foundation.logRepo.log(
      channel.readiness === 'ready' ? 'info' : channel.readiness === 'partial' ? 'warn' : 'info',
      'Bootstrap',
      `Mesh channel ${channel.id}: ${channel.readiness}/${channel.transport}. ${channel.notes.join(' ')}`,
    );
  }

  if (foundation.capabilityLifecycleService.shouldBootCapability('maintenance-automation')) {
    setTimeout(() => {
      foundation.maintenanceAutomation.start();
      foundation.capabilityLifecycleService.markCapabilityState(
        'maintenance-automation',
        'active',
        'Recurring automation started after the main bootstrap.',
      );
      foundation.logRepo.log('info', 'MaintenanceAutomationService', 'Recurring automation started after the main bootstrap.');
    }, 30_000).unref();
  } else {
    foundation.capabilityLifecycleService.markCapabilityState(
      'maintenance-automation',
      'dormant',
      `Profile ${foundation.runtimeProfileService.getProfile()} kept recurring maintenance disabled on boot.`,
    );
  }

  try {
    const { ChannelGatewayFactory } = await import('../domain/channels/infrastructure/gateway/ChannelGatewayFactory.js');
    const { OutboxRetryService } = await import('../application/services/OutboxRetryService.js');
    const gatewayRegistry = ChannelGatewayFactory.createAll();
    const outboxRetryService = OutboxRetryService.getInstance(gatewayRegistry);
    outboxRetryService.start();
    foundation.logRepo.log('info', 'OutboxRetryService', 'Outbox retry daemon started successfully.');

    const { configureScaleToZeroRuntime } = await import('../infrastructure/gateway/src/gateways/ScaleToZeroRuntime.js');
    const scaleEnabled = String(process.env.ZAVORTH_SCALE_TO_ZERO || '').trim().toLowerCase();
    const enabled = scaleEnabled === '1' || scaleEnabled === 'true' || scaleEnabled === 'on'
      || String(process.env.ZAVORTH_CLOUD_IDLE || '').trim().toLowerCase() === '1';
    const idleTimeoutMs = Number(process.env.ZAVORTH_SCALE_TO_ZERO_IDLE_MS || 300_000);
    const manager = configureScaleToZeroRuntime({
      enabled,
      defaultIdleTimeoutMs: Number.isFinite(idleTimeoutMs) && idleTimeoutMs > 0 ? idleTimeoutMs : 300_000,
    }, { registry: gatewayRegistry });
    if (enabled) {
      manager.start();
      foundation.logRepo.log(
        'info',
        'ScaleToZeroManager',
        `Gateway adapter idle enabled (timeout ${manager.getConfig().defaultIdleTimeoutMs}ms). Not cloud host hibernation.`,
      );
    } else {
      foundation.logRepo.log(
        'info',
        'ScaleToZeroManager',
        'Gateway adapter idle disabled. Set ZAVORTH_SCALE_TO_ZERO=1 to enable in-process channel shutdown.',
      );
    }
  } catch (error: unknown) {
    foundation.logRepo.log('warn', 'OutboxRetryService', `Failed to start outbox retry or scale-to-zero: ${describeError(error)}`);
  }

  supervisor.markBootReady();
}

function composeChannelBootWiring(surfaceRuntime: BootstrapSurfaceRuntime): ChannelGatewayWiring {
  const wiring = buildChannelGatewayBootWiring(
    surfaceRuntime.gateways as unknown as Record<string, ChannelGatewayProbeSource | undefined>,
  );
  // The primary control-surface plugin owns its boot wiring under its own id —
  // resolved from the declarative catalog, never named here (P8/S0: no
  // privileged channel in the generic boot layer).
  const primaryPluginId = getChannelPluginRegistry().getPrimarySurfaceId();
  if (!primaryPluginId) {
    throw new Error(
      'No primary channel plugin resolved: the declarative catalog must enable exactly one plugin with primary: true.',
    );
  }
  wiring[primaryPluginId] = {
    start: () => surfaceRuntime.botGateway.startZavorthControlSurface(),
    probeRuntime: () => ({
      running: surfaceRuntime.botGateway.isStarted(),
      detail: 'control surface reports its own started state',
    }),
  };
  return wiring;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
