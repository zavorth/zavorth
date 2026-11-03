/**
 * Discord setup guidance declaration.
 *
 * Discord owns its setup copy: env vars written by the setup guide (native
 * and bridge-first variants), apply summary, next steps, the operator
 * prepare checklist, the action hint, and the bridge secret file
 * resolution. Central services consult this declaration through the setup
 * guidance registry and never name the channel.
 */

import path from 'path';
import { config } from '../../../../../shared/config/index.js';
import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';

/**
 * Resolves the Discord bridge secret file location: an explicit candidate
 * (input value or DISCORD_BRIDGE_SECRET_FILE env) wins — relative paths
 * resolve against the project root — and the supervised runtime default
 * lives under .zavorth.
 */
export function resolveDiscordBridgeSecretFile(projectRoot: string, candidate: string | undefined): string {
  const normalized = String(candidate || connectorCredentials.discordBridgeSecretFile() || '').trim();
  if (normalized) {
    return path.isAbsolute(normalized)
      ? normalized
      : path.resolve(projectRoot, normalized);
  }
  return path.resolve(projectRoot, '.zavorth', 'discord-bridge.secret');
}

export const discordSetupGuidance: ChannelSetupGuidance = {
  channelId: 'discord',
  modes: ['native', 'bridge'],
  envVars: [
    {
      key: 'DISCORD_BOT_TOKEN',
      modes: ['native'],
      inputField: 'botToken',
      envFallback: 'DISCORD_BOT_TOKEN',
    },
    {
      key: 'DISCORD_ALLOWED_GUILD_IDS',
      inputField: 'allowedGuildIds',
      envFallback: 'DISCORD_ALLOWED_GUILD_IDS',
    },
    {
      key: 'DISCORD_ALLOWED_CHANNEL_IDS',
      inputField: 'allowedChannelIds',
      envFallback: 'DISCORD_ALLOWED_CHANNEL_IDS',
    },
    {
      key: 'DISCORD_OWNER_USER_IDS',
      inputField: 'ownerUserIds',
      envFallback: 'DISCORD_OWNER_USER_IDS',
    },
    {
      key: 'DISCORD_ALLOW_DMS',
      inputField: 'allowDms',
      envFallback: 'DISCORD_ALLOW_DMS',
      fallback: 'false',
    },
    {
      key: 'DISCORD_BRIDGE_ENABLED',
      modes: ['bridge'],
      value: 'true',
    },
    {
      key: 'DISCORD_BRIDGE_SECRET_FILE',
      modes: ['bridge'],
      resolveValue: ({ projectRoot, values }) => resolveDiscordBridgeSecretFile(
        projectRoot,
        typeof values.bridgeSecretFile === 'string' ? values.bridgeSecretFile : undefined,
      ),
    },
    {
      key: 'DISCORD_BRIDGE_ALLOW_DMS',
      modes: ['bridge'],
      inputField: 'allowDms',
      envFallback: 'DISCORD_BRIDGE_ALLOW_DMS',
      fallback: 'false',
    },
    {
      key: 'DISCORD_PUBLIC_SERVER_MODE',
      modes: ['native'],
      inputField: 'publicServerMode',
      envFallback: 'DISCORD_PUBLIC_SERVER_MODE',
      fallback: 'false',
    },
    {
      key: 'DISCORD_COMMAND_EXPOSURE',
      modes: ['native'],
      inputField: 'commandExposure',
      envFallback: 'DISCORD_COMMAND_EXPOSURE',
      fallback: 'minimal',
    },
  ],
  applySummary: {
    bridge: 'Discord bridge-first has been prepared with secret file and base policy.',
    '*': 'Discord native is ready for final configuration in the .env file.',
  },
  nextSteps: {
    bridge: [
      'Distribute the bridge secret file securely before connecting an external relay.',
      'Review allowed guilds, channels, and owners before rollout.',
      'Run npm run test:channels:smoke when the Discord runtime is running.',
    ],
    '*': [
      'Fill in DISCORD_BOT_TOKEN and Discord allowlists before rollout.',
      'Review slash command exposure and operational owners.',
      'Run npm run test:channels:smoke to validate the native gateway.',
    ],
  },
  prepareChecklist: {
    '*': [
      'Review allowed guilds/channels and slash-command exposure before expanding rollout.',
    ],
  },
  actionHint: {
    '*': {
      ready: 'Review the Discord policy and the adapter runtime before expanding rollout.',
    },
  },
  channelProviderProbe: true,
  resolveProbeCheckedTarget: ({ fallbackTarget }) =>
    String(config.discordBotToken || '').trim()
      ? 'https://discord.com/api/v10/users/@me'
      : fallbackTarget,
  isRuntimeReady: () =>
    Boolean(
      String(config.discordBotToken || '').trim()
      && (
        config.discordPublicServerMode
        || ((config.discordAllowedGuildIds || []).length > 0 && (config.discordOwnerUserIds || []).length > 0)
      ),
    ),
};
