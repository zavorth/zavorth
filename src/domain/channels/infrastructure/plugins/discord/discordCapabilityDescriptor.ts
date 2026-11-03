/**
 * Discord capability descriptor declaration.
 *
 * Discord owns its platform capability description: readiness, transport,
 * env keys, and operator notes. The platform capability service consults
 * this declaration by channel id and never names the channel.
 */

import { config } from '../../../../../shared/config/index.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import type {
  CapabilityDescriptor,
  PlatformCapabilityRuntime,
} from '../../../../../domain/ecosystem/platform-capability/PlatformCapabilityTypes.js';

export function describeDiscordCapability(runtime: PlatformCapabilityRuntime): CapabilityDescriptor {
  const nativeConfigured = Boolean(config.discordBotToken);
  const configured = Boolean(
    nativeConfigured ||
    config.discordBridgeEnabled ||
    config.discordAllowedGuildIds.length > 0 ||
    config.discordAllowedChannelIds.length > 0 ||
    connectorCredentials.discordBridgeSecret() ||
    connectorCredentials.discordBridgeSecretFile(),
  );
  const policyReady =
    (nativeConfigured || config.discordBridgeEnabled) &&
    (config.discordAllowDms || config.discordAllowedGuildIds.length > 0) &&
    (!config.discordPublicServerMode || config.discordAllowedChannelIds.length > 0);
  const runtimeStatus = runtime.readDiscordBridgeRuntimeStatus();
  const runtimeReady = Boolean(
    runtimeStatus &&
    runtimeStatus.enabled &&
    runtimeStatus.started &&
    !runtimeStatus.lastError,
  );

  return {
    platform: 'discord',
    implementationState: nativeConfigured ? 'full' : configured ? 'partial' : 'planned',
    readiness: policyReady && runtimeReady ? 'ready' : configured ? 'partial' : 'planned',
    configured,
    transport: nativeConfigured ? 'native' : configured ? 'local' : 'planned',
    envKeys: [
      'DISCORD_BRIDGE_ENABLED',
      'DISCORD_BRIDGE_SECRET',
      'DISCORD_BRIDGE_SECRET_FILE',
      'DISCORD_ALLOWED_GUILD_IDS',
      'DISCORD_ALLOWED_CHANNEL_IDS',
      'DISCORD_ALLOW_DMS',
      'DISCORD_BRIDGE_ALLOW_DMS',
      'DISCORD_BOT_TOKEN',
      'DISCORD_PUBLIC_SERVER_MODE',
      'DISCORD_COMMAND_EXPOSURE',
      'DISCORD_OWNER_USER_IDS',
      'DISCORD_REQUIRE_OWNER_FOR_OPERATIONAL',
      'DISCORD_OPERATOR_USER_IDS',
      'DISCORD_ALLOW_ATTACHMENTS_IN_PUBLIC_SERVER_MODE',
      'DISCORD_MAX_MESSAGE_CHARS',
      'DISCORD_RATE_LIMIT_WINDOW_MS',
      'DISCORD_RATE_LIMIT_MAX_REQUESTS',
    ],
    notes: configured
      ? [
          policyReady
            ? runtimeReady
              ? nativeConfigured ? 'Discord native gateway is configured and the runtime is healthy.'
                : 'Discord bridge-first adapter is enabled and the local relay runtime is healthy.'
              : nativeConfigured ? 'Discord native gateway is configured, but the runtime is not healthy yet.'
                : 'Discord bridge-first adapter is configured, but the local relay runtime is not healthy yet.'
            : nativeConfigured ? 'Discord native gateway is present, but the guild/DM policy is not complete yet.'
              : 'Discord bridge-first adapter is present, but the guild/DM policy is not complete yet.',
          runtimeStatus?.lastError ? `Latest Discord runtime error: ${runtimeStatus.lastError}`
            : 'Runtime readiness depends on the Discord status snapshot on disk.',
          config.discordAllowedChannelIds.length > 0
            ? `Active channel rollout for ${config.discordAllowedChannelIds.length} Discord channel(s).`
            : config.discordPublicServerMode ? 'Public server mode is active: configure DISCORD_ALLOWED_CHANNEL_IDS before enabling Discord.'
              : 'No channel allowlist; prefer DISCORD_ALLOWED_CHANNEL_IDS in busy servers.',
          `Current slash command exposure: ${config.discordCommandExposure}.`,
          config.discordRequireOwnerForOperational
            ? config.discordOwnerUserIds.length > 0
              ? `Sensitive Discord operation is owner-only for ${config.discordOwnerUserIds.length} owner(s).`
              : 'Sensitive Discord operation is owner-only, but DISCORD_OWNER_USER_IDS has not been configured yet.'
            : `Sensitive Discord operation can use operator IDs (${config.discordOperatorUserIds.length} configured(s)).`,
          config.discordPublicServerMode
            ? config.discordAllowAttachmentsInPublicServerMode ? 'Discord public server mode allows attachments by policy; review this carefully.'
              : 'Discord public server mode blocks attachments by default to reduce abuse and prompt injection.'
            : 'Discord public server guardrails remain available for safe rollout.',
          nativeConfigured ? 'Native Discord client is preferred when DISCORD_BOT_TOKEN is configured.'
            : 'Transport remains local relay for now; a native Discord client is still pending.',
        ]
      : [
          'Discord has a Zavorth runtime path, but remains disabled until credentials and valid policy are connected.',
          'Set DISCORD_BOT_TOKEN or enable the local bridge with proper allowlists to activate inbound, outbound, and official doctor.',
        ],
  };
}
