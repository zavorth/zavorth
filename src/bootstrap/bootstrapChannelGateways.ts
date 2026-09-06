import { config } from '../config/index.js';
import { logger } from '../logger.js';
import type {
  BootstrapFoundation,
  BootstrapSupervisor,
  BootstrapSurfaceRuntime,
  SurfaceGatewayKey,
  SurfaceGatewayMap,
} from './bootstrapTypes.js';
import { SURFACE_GATEWAY_KEYS } from './bootstrapTypes.js';

/**
 * Per-channel boot policies expressed as data, not re-typed code paths.
 * Only channels with behavior that differs from the default start/catch loop
 * need an entry here; every other channel boots through the uniform path.
 */
type ChannelBootPolicy = {
  readonly beforeStart?: (context: BootContext) => void;
  readonly onStartError?: (error: unknown, context: BootContext) => 'fail-closed' | 'warn';
  readonly displayName: string;
};

type BootContext = {
  foundation: BootstrapFoundation;
  supervisor: BootstrapSupervisor;
};

const DISPLAY_NAME: Record<SurfaceGatewayKey, string> = {
  telegram: 'Telegram',
  discord: 'Discord',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  slack: 'Slack',
  signal: 'Signal',
  imessage: 'iMessage',
  teams: 'Teams',
  email: 'Email',
};

const CHANNEL_BOOT_POLICIES: Partial<Record<SurfaceGatewayKey, ChannelBootPolicy>> = {
  telegram: {
    displayName: 'Telegram',
    beforeStart: ({ supervisor }) => {
      supervisor.updateProgress('telegram-gateway');
      logger.info('[BOOT] telegram-gateway');
    },
  },
  discord: {
    displayName: 'Discord',
    onStartError: (error, { foundation }) => {
      const message = `Failed to start Discord gateway: ${describeError(error)}`;
      if (
        foundation.discordBootPolicy.shouldFailClosed({
          requiredOnBoot: config.discordRequiredOnBoot,
          nativeTokenConfigured: Boolean(config.discordBotToken),
          bridgeConfigured: config.discordBridgeEnabled,
        })
      ) {
        foundation.logRepo.log('error', 'DiscordGateway', `${message} Boot is running in fail-closed mode.`);
        return 'fail-closed';
      }
      foundation.logRepo.log('warn', 'DiscordGateway', message);
      return 'warn';
    },
  },
};

export async function startChannelGateways(
  foundation: BootstrapFoundation,
  surfaceRuntime: BootstrapSurfaceRuntime,
  supervisor: BootstrapSupervisor,
): Promise<void> {
  for (const gatewayKey of SURFACE_GATEWAY_KEYS) {
    await startSurfaceGateway(gatewayKey, surfaceRuntime.gateways[gatewayKey], foundation, supervisor);
  }

  // WhatsApp Baileys bridge autostart is a WhatsApp-specific sidecar, not a
  // generic gateway start; it only runs when the channel profile requests it.
  await startWhatsAppBridgeSidecar(foundation, surfaceRuntime);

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
    const { ChannelGatewayFactory } = await import('../gateways/ChannelGatewayFactory.js');
    const { OutboxRetryService } = await import('../services/OutboxRetryService.js');
    const gatewayRegistry = ChannelGatewayFactory.createAll();
    const outboxRetryService = OutboxRetryService.getInstance(gatewayRegistry);
    outboxRetryService.start();
    foundation.logRepo.log('info', 'OutboxRetryService', 'Outbox retry daemon started successfully.');

    const { configureScaleToZeroRuntime } = await import('../gateways/ScaleToZeroRuntime.js');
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

async function startSurfaceGateway(
  gatewayKey: SurfaceGatewayKey,
  gateway: SurfaceGatewayMap[SurfaceGatewayKey],
  foundation: BootstrapFoundation,
  supervisor: BootstrapSupervisor,
): Promise<void> {
  const policy = CHANNEL_BOOT_POLICIES[gatewayKey];
  const displayName = policy?.displayName ?? DISPLAY_NAME[gatewayKey];
  const gatewayName = `${gatewayKey}Gateway`;
  const activeMessage = `${displayName} gateway active on boot.`;
  const dormantMessage = `Profile ${foundation.runtimeProfileService.getProfile()} does not prewarm ${displayName}.`;

  if (!foundation.capabilityLifecycleService.shouldBootCapability(gatewayKey)) {
    foundation.capabilityLifecycleService.markCapabilityState(gatewayKey, 'dormant', dormantMessage);
    return;
  }

  policy?.beforeStart?.({ foundation, supervisor });

  try {
    await Promise.resolve(gateway.start?.());
  } catch (error: unknown) {
    const verdict = policy?.onStartError?.(error, { foundation, supervisor }) ?? 'warn';
    if (verdict === 'fail-closed') {
      throw error;
    }
    foundation.logRepo.log(
      'warn',
      gatewayName,
      `Failed to start prepared gateway for ${gatewayKey}: ${describeError(error)}`,
    );
  }
  foundation.capabilityLifecycleService.markCapabilityState(gatewayKey, 'active', activeMessage);
}

async function startWhatsAppBridgeSidecar(
  foundation: BootstrapFoundation,
  surfaceRuntime: BootstrapSurfaceRuntime,
): Promise<void> {
  try {
    const provider = String(process.env.WHATSAPP_PROVIDER || '').trim().toLowerCase();
    const autoBridge = ['1', 'true', 'on', 'yes'].includes(String(process.env.WHATSAPP_BRIDGE_AUTOSTART || '').trim().toLowerCase());
    const autoPoll = ['1', 'true', 'on', 'yes'].includes(String(process.env.WHATSAPP_BRIDGE_POLL || '').trim().toLowerCase());
    if (provider !== 'baileys' || (!autoBridge && !autoPoll)) {
      return;
    }
    const { getWhatsAppBridgeSupervisor, getWhatsAppBridgeInboundPoller } = await import('../services/WhatsAppBridgeRuntime.js');
    const supervisor = getWhatsAppBridgeSupervisor(process.cwd());
    if (autoBridge) {
      const started = await supervisor.start();
      foundation.logRepo.log(
        'info',
        'WhatsAppBridgeSupervisor',
        `Baileys T2 bridge autostart desired=${started.desired} running=${started.process.running} packageReady=${started.packageReady}.`,
      );
    }
    if (autoPoll) {
      const poller = getWhatsAppBridgeInboundPoller({
        gateway: surfaceRuntime.gateways.whatsapp,
        bridgeUrl: supervisor.bridgeUrl,
      });
      poller.start();
      foundation.logRepo.log(
        'info',
        'WhatsAppBridgeInboundPoller',
        `Baileys inbound long-poll started against ${supervisor.bridgeUrl}/messages.`,
      );
    }
  } catch (error: unknown) {
    foundation.logRepo.log(
      'warn',
      'WhatsAppBridgeSupervisor',
      `Baileys bridge bootstrap skipped: ${describeError(error)}`,
    );
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
