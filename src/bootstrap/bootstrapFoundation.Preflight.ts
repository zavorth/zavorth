import { config } from '../shared/config/index.js';
import { logger } from '../logger.js';
import { DiscordBootPolicyService } from '../domain/channels/infrastructure/plugins/discord/DiscordBootPolicyService.js';
import { PlatformCapabilityService } from '../domain/ecosystem/application/PlatformCapabilityService.js';
import type { BootstrapPreflight } from './bootstrapTypes.js';

/**
 * Channel preflight: audits which messaging surfaces are configured and
 * ready before any runtime wiring happens. It either returns the preflight
 * bundle consumed by the foundation composition or throws when no
 * operational channel exists.
 */
export function runCapabilityPreflightWiring(): BootstrapPreflight {
  const platformCapabilityService = new PlatformCapabilityService();
  const capabilities = platformCapabilityService.getCapabilities();
  const summary = platformCapabilityService.getSummary();
  const discordBootPolicy = new DiscordBootPolicyService();

  discordBootPolicy.assertConfiguration({
    requiredOnBoot: config.discordRequiredOnBoot,
    nativeTokenConfigured: Boolean(config.discordBotToken),
    bridgeConfigured: config.discordBridgeEnabled,
  });

  logger.info('Preflight of channels configured in this runtime:');
  for (const capability of capabilities) {
    logger.info(
      `- ${capability.platform}: ${capability.readiness}/${capability.implementationState} (${capability.transport})`,
    );
  }

  if (summary.ready.length === 0) {
    const localSurfaces = platformCapabilityService.getLocalSurfaceCapabilities();
    if (localSurfaces.length === 0) {
      logger.error('No operational channel is ready to receive messages.');
      logger.error('At least one channel must be configured and ready.');

      if (summary.partial.length > 0 || summary.planned.length > 0 || summary.disabled.length > 0) {
        logger.error(
          `- Non-operational channels: ${[...summary.partial, ...summary.planned, ...summary.disabled].join(', ')}`,
        );
      }

      throw new Error('No operational channel is ready. Configure at least one channel before starting the runtime.');
    }
    logger.warn(
      `No remote messaging channel is ready; continuing with local surfaces only: ${localSurfaces.map((entry) => entry.surface).join(', ')}.`,
    );
  }

  return {
    platformCapabilityService,
    capabilities,
    summary,
    discordBootPolicy,
  };
}
