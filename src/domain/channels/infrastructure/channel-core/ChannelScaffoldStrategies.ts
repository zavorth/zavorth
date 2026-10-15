import path from 'path';
import type { ChannelInstallMode, ChannelModeDefinition, ChannelScaffoldStrategy } from './ChannelScaffoldStrategy.js';

type EnvMap = Record<string, string>;

function detectTelegramCurrentMode(envMap: EnvMap): ChannelInstallMode | null {
  return String(envMap.TELEGRAM_BOT_TOKEN || '').trim() || String(envMap.TELEGRAM_ALLOWED_USER_IDS || '').trim() ? 'native'
    : null;
}

function detectDiscordCurrentMode(envMap: EnvMap): ChannelInstallMode | null {
  if (String(envMap.DISCORD_BOT_TOKEN || '').trim()) {
    return 'native';
  }
  if (String(envMap.DISCORD_BRIDGE_ENABLED || '').trim().toLowerCase() === 'true') {
    return 'bridge';
  }
  return null;
}

function detectWhatsAppCurrentMode(envMap: EnvMap): ChannelInstallMode | null {
  const provider = String(envMap.WHATSAPP_PROVIDER || '').trim().toLowerCase();
  if (provider === 'cloud-api') {
    return 'cloud-api';
  }
  if (provider === 'baileys') {
    return 'baileys';
  }
  if (provider === 'stub') {
    return 'stub';
  }
  if (String(envMap.WHATSAPP_ENABLED || '').trim().toLowerCase() === 'true' || provider === 'local') {
    return 'local';
  }
  return null;
}

function detectInstagramCurrentMode(envMap: EnvMap): ChannelInstallMode | null {
  const provider = String(envMap.INSTAGRAM_PROVIDER || '').trim().toLowerCase();
  if (provider === 'meta-messaging') {
    return 'meta-messaging';
  }
  if (provider === 'stub') {
    return 'stub';
  }
  if (
    String(envMap.INSTAGRAM_ENABLED || '').trim().toLowerCase() === 'true'
    || String(envMap.INSTAGRAM_BUSINESS_ACCOUNT_ID || '').trim()
    || String(envMap.INSTAGRAM_ALLOWED_RECIPIENT_IDS || '').trim()
    || provider === 'local'
  ) {
    return 'local';
  }
  return null;
}

function detectSlackCurrentMode(envMap: EnvMap): ChannelInstallMode | null {
  const transport = String(envMap.SLACK_TRANSPORT || '').trim().toLowerCase();
  if (transport === 'native' || String(envMap.SLACK_BOT_TOKEN || '').trim()) {
    return 'native';
  }
  if (transport === 'stub') {
    return 'stub';
  }
  if (String(envMap.SLACK_ENABLED || '').trim().toLowerCase() === 'true' || transport === 'local') {
    return 'local';
  }
  return null;
}

function detectSignalCurrentMode(envMap: EnvMap): ChannelInstallMode | null {
  if (
    String(envMap.SIGNAL_ENABLED || '').trim().toLowerCase() === 'true'
    || String(envMap.SIGNAL_CLI_PATH || '').trim()
    || String(envMap.SIGNAL_JSONRPC_URL || '').trim()
  ) {
    return 'signal-cli';
  }
  return null;
}

function detectIMessageCurrentMode(envMap: EnvMap): ChannelInstallMode | null {
  if (
    String(envMap.IMESSAGE_ENABLED || '').trim().toLowerCase() === 'true'
    || String(envMap.IMESSAGE_NODE_ID || '').trim()
    || String(envMap.IMESSAGE_BRIDGE_SCRIPT || '').trim()
  ) {
    return 'mac-bridge';
  }
  return null;
}

function detectTeamsCurrentMode(envMap: EnvMap): ChannelInstallMode | null {
  if (
    String(envMap.TEAMS_ENABLED || '').trim().toLowerCase() === 'true'
    || String(envMap.TEAMS_APP_ID || '').trim()
  ) {
    return 'graph-bot';
  }
  return null;
}

function detectEmailCurrentMode(envMap: EnvMap): ChannelInstallMode | null {
  const transport = String(envMap.EMAIL_TRANSPORT || '').trim().toLowerCase();
  if (
    String(envMap.EMAIL_ENABLED || '').trim().toLowerCase() === 'true'
    || String(envMap.EMAIL_SMTP_HOST || envMap.SMTP_HOST || '').trim()
    || String(envMap.EMAIL_ALLOWED_RECIPIENTS || '').trim()
  ) {
    return transport === 'smtp-imap'
      || String(envMap.EMAIL_SMTP_HOST || envMap.SMTP_HOST || '').trim() ? 'smtp-imap'
      : 'local-outbox';
  }
  return null;
}

function buildTelegramModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_ALLOWED_USER_IDS'],
    recommendedMode: 'native',
    webhookPath: null,
    summary: 'Telegram operates through bot token + allowed operators. It does not require an external webhook.',
    scaffoldEntries: () => [
      { key: 'TELEGRAM_BOT_TOKEN', value: '' },
      { key: 'TELEGRAM_ALLOWED_USER_IDS', value: '' },
    ],
    directories: () => [],
    nextSteps: () => [
      'Get the token from @BotFather.',
      'Find your user id with @userinfobot.',
      'Run npm run test:channels:smoke after filling the fields.',
    ],
  };
}

function buildDiscordNativeModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: ['DISCORD_BOT_TOKEN', 'DISCORD_ALLOWED_GUILD_IDS'],
    recommendedMode: 'native',
    webhookPath: null,
    summary: 'Discord native mode uses a bot token, guild allowlist, and operational policy.',
    scaffoldEntries: () => [
      { key: 'DISCORD_BOT_TOKEN', value: '' },
      { key: 'DISCORD_ALLOWED_GUILD_IDS', value: '' },
      { key: 'DISCORD_ALLOWED_CHANNEL_IDS', value: '' },
      { key: 'DISCORD_OWNER_USER_IDS', value: '' },
      { key: 'DISCORD_PUBLIC_SERVER_MODE', value: 'false', overwrite: true },
      { key: 'DISCORD_COMMAND_EXPOSURE', value: 'minimal', overwrite: true },
    ],
    directories: () => [],
    nextSteps: () => [
      'Create the bot and invite it to the authorized guild.',
      'Fill guilds, channels, and owners before opening rollout.',
      'Run npm run test:channels:smoke to validate the bot token.',
    ],
  };
}

function buildDiscordBridgeModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: ['DISCORD_BRIDGE_ENABLED', 'DISCORD_BRIDGE_SECRET'],
    recommendedMode: 'bridge',
    webhookPath: null,
    summary: 'Discord bridge uses a local relay with shared secret and allowlists.',
    scaffoldEntries: (root) => [
      { key: 'DISCORD_BRIDGE_ENABLED', value: 'true', overwrite: true },
      { key: 'DISCORD_BRIDGE_SECRET', value: '' },
      { key: 'DISCORD_ALLOWED_GUILD_IDS', value: '' },
      { key: 'DISCORD_ALLOWED_CHANNEL_IDS', value: '' },
      { key: 'DISCORD_BRIDGE_INBOX_DIR', value: path.join(root, 'data', 'discord-bridge', 'inbox') },
      { key: 'DISCORD_BRIDGE_OUTBOX_DIR', value: path.join(root, 'data', 'discord-bridge', 'outbox') },
      { key: 'DISCORD_BRIDGE_STATUS_FILE', value: path.join(root, 'data', 'runtime', 'discord-bridge-status.json') },
    ],
    directories: (root) => [
      path.join(root, 'data', 'discord-bridge', 'inbox'),
      path.join(root, 'data', 'discord-bridge', 'outbox'),
      path.join(root, 'data', 'runtime'),
    ],
    nextSteps: () => [
      'Set the bridge secret and guild allowlists.',
      'Start the local relay before exposing this channel in the mesh.',
      'Run npm run test:channels:smoke to validate the bridge snapshot.',
    ],
  };
}

function buildWhatsAppCloudApiModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: [
      'WHATSAPP_PROVIDER',
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
      'WHATSAPP_ALLOWED_CHAT_IDS',
    ],
    recommendedMode: 'cloud-api',
    webhookPath: '/api/webhooks/whatsapp',
    summary: 'WhatsApp Cloud API uses the official Meta callback and real outbound delivery.',
    scaffoldEntries: (root) => [
      { key: 'WHATSAPP_ENABLED', value: 'true', overwrite: true },
      { key: 'WHATSAPP_PROVIDER', value: 'cloud-api', overwrite: true },
      { key: 'WHATSAPP_CLOUD_API_VERSION', value: 'v20.0', overwrite: true },
      { key: 'WHATSAPP_PHONE_NUMBER_ID', value: '' },
      { key: 'WHATSAPP_ACCESS_TOKEN', value: '' },
      { key: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN', value: '' },
      { key: 'WHATSAPP_ALLOWED_CHAT_IDS', value: '' },
      { key: 'WHATSAPP_STATUS_FILE', value: path.join(root, 'data', 'runtime', 'whatsapp-status.json') },
    ],
    directories: (root) => [path.join(root, 'data', 'runtime')],
    nextSteps: (webhookUrl) => [
      'Create the Meta app and generate phone number id plus access token.',
      webhookUrl ? `Register ${webhookUrl} as the WhatsApp callback.`
        : 'Configure ZAVORTH_PUBLIC_BASE_URL before registering the WhatsApp callback.',
      'Run npm run test:channels:smoke to validate Graph API and webhook.',
    ],
  };
}

function buildWhatsAppBaileysModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: ['WHATSAPP_PROVIDER', 'WHATSAPP_SESSION_DIR', 'WHATSAPP_ALLOWED_CHAT_IDS'],
    recommendedMode: 'baileys',
    webhookPath: null,
    summary: 'WhatsApp Baileys prepares the runtime for a persistent local session.',
    scaffoldEntries: (root) => [
      { key: 'WHATSAPP_ENABLED', value: 'true', overwrite: true },
      { key: 'WHATSAPP_PROVIDER', value: 'baileys', overwrite: true },
      { key: 'WHATSAPP_SESSION_DIR', value: path.join(root, 'data', 'whatsapp-session') },
      { key: 'WHATSAPP_ALLOWED_CHAT_IDS', value: '' },
      { key: 'WHATSAPP_OUTBOX_DIR', value: path.join(root, 'data', 'whatsapp-bridge', 'outbox') },
      { key: 'WHATSAPP_STATUS_FILE', value: path.join(root, 'data', 'runtime', 'whatsapp-status.json') },
    ],
    directories: (root) => [
      path.join(root, 'data', 'whatsapp-session'),
      path.join(root, 'data', 'whatsapp-bridge', 'outbox'),
      path.join(root, 'data', 'runtime'),
    ],
    nextSteps: () => [
      'Use this mode when you want a persistent local WhatsApp session.',
      'Fill allowed chats before opening rollout.',
      'Run npm run test:channels:smoke to validate the Baileys provider snapshot.',
    ],
  };
}

function buildWhatsAppLocalModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: ['WHATSAPP_PROVIDER', 'WHATSAPP_ALLOWED_CHAT_IDS'],
    recommendedMode: 'local',
    webhookPath: null,
    summary: 'WhatsApp local transport prepares the channel for local smoke checks and Channel Mesh without a live provider.',
    scaffoldEntries: (root) => [
      { key: 'WHATSAPP_ENABLED', value: 'true', overwrite: true },
      { key: 'WHATSAPP_PROVIDER', value: 'local', overwrite: true },
      { key: 'WHATSAPP_ALLOWED_CHAT_IDS', value: '' },
      { key: 'WHATSAPP_OUTBOX_DIR', value: path.join(root, 'data', 'whatsapp-bridge', 'outbox') },
      { key: 'WHATSAPP_STATUS_FILE', value: path.join(root, 'data', 'runtime', 'whatsapp-status.json') },
    ],
    directories: (root) => [
      path.join(root, 'data', 'whatsapp-bridge', 'outbox'),
      path.join(root, 'data', 'runtime'),
    ],
    nextSteps: () => [
      'Use this mode to prepare WhatsApp before connecting a real provider.',
      'Fill allowed chats to make the local smoke check more faithful.',
      'Run npm run test:channels:smoke to validate the WhatsApp local transport snapshot.',
    ],
  };
}

function buildInstagramMetaMessagingModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: [
      'INSTAGRAM_PROVIDER',
      'INSTAGRAM_BUSINESS_ACCOUNT_ID',
      'INSTAGRAM_ACCESS_TOKEN',
      'INSTAGRAM_WEBHOOK_VERIFY_TOKEN',
      'INSTAGRAM_ALLOWED_RECIPIENT_IDS',
    ],
    recommendedMode: 'meta-messaging',
    webhookPath: '/api/webhooks/instagram',
    summary: 'Instagram Messaging API uses the official Meta webhook and real outbound delivery for allowed recipients.',
    scaffoldEntries: (root) => [
      { key: 'INSTAGRAM_ENABLED', value: 'true', overwrite: true },
      { key: 'INSTAGRAM_PROVIDER', value: 'meta-messaging', overwrite: true },
      { key: 'INSTAGRAM_GRAPH_API_VERSION', value: 'v20.0', overwrite: true },
      { key: 'INSTAGRAM_BUSINESS_ACCOUNT_ID', value: '' },
      { key: 'INSTAGRAM_ACCESS_TOKEN', value: '' },
      { key: 'INSTAGRAM_WEBHOOK_VERIFY_TOKEN', value: '' },
      { key: 'INSTAGRAM_ALLOWED_RECIPIENT_IDS', value: '' },
      { key: 'INSTAGRAM_STATUS_FILE', value: path.join(root, 'data', 'runtime', 'instagram-status.json') },
      { key: 'ZAVORTH_CHANNEL_POLICY_INSTAGRAM_OPEN', value: 'false', overwrite: true },
      { key: 'ZAVORTH_CHANNEL_POLICY_INSTAGRAM_ALLOWED', value: '' },
    ],
    directories: (root) => [path.join(root, 'data', 'runtime')],
    nextSteps: (webhookUrl) => [
      'Create or link an authorized Professional/Business account in the Meta app.',
      webhookUrl ? `Register ${webhookUrl} as the Instagram Messaging API callback.`
        : 'Configure ZAVORTH_PUBLIC_BASE_URL before registering the Instagram callback.',
      'Fill allowed recipients before enabling any real DM.',
      'Run npm run test:channels:smoke to validate Graph API and webhook.',
    ],
  };
}

function buildInstagramLocalModeDefinition(isStub: boolean): ChannelModeDefinition {
  return {
    requiredEnvKeys: ['INSTAGRAM_ENABLED', 'INSTAGRAM_ALLOWED_RECIPIENT_IDS'],
    recommendedMode: 'local',
    webhookPath: null,
    summary: 'Instagram local transport keeps the channel visible, governed, and testable without sending real DMs before the Meta Messaging API is connected.',
    scaffoldEntries: (root) => [
      { key: 'INSTAGRAM_ENABLED', value: 'true', overwrite: true },
      { key: 'INSTAGRAM_PROVIDER', value: isStub ? 'stub' : 'local', overwrite: true },
      { key: 'INSTAGRAM_ALLOWED_RECIPIENT_IDS', value: '' },
      { key: 'INSTAGRAM_OUTBOX_DIR', value: path.join(root, 'data', 'instagram-bridge', 'outbox') },
      { key: 'INSTAGRAM_STATUS_FILE', value: path.join(root, 'data', 'runtime', 'instagram-status.json') },
      { key: 'ZAVORTH_CHANNEL_POLICY_INSTAGRAM_OPEN', value: 'false', overwrite: true },
      { key: 'ZAVORTH_CHANNEL_POLICY_INSTAGRAM_ALLOWED', value: '' },
    ],
    directories: (root) => [
      path.join(root, 'data', 'instagram-bridge', 'outbox'),
      path.join(root, 'data', 'runtime'),
    ],
    nextSteps: () => [
      'Use this mode to keep Instagram in Channel Mesh without real DMs.',
      'Fill allowed recipients to validate policy and the local broadcast test.',
      'Promote to INSTAGRAM_PROVIDER=meta-messaging when official Meta credentials are ready.',
    ],
  };
}

function buildSlackNativeModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: ['SLACK_BOT_TOKEN', 'SLACK_SIGNING_SECRET', 'SLACK_ALLOWED_CHANNEL_IDS'],
    recommendedMode: 'native',
    webhookPath: '/api/webhooks/slack',
    summary: 'Slack native mode uses Web API plus a verified-signature webhook.',
    scaffoldEntries: (root) => [
      { key: 'SLACK_ENABLED', value: 'true', overwrite: true },
      { key: 'SLACK_TRANSPORT', value: 'native', overwrite: true },
      { key: 'SLACK_BOT_TOKEN', value: '' },
      { key: 'SLACK_SIGNING_SECRET', value: '' },
      { key: 'SLACK_API_BASE_URL', value: 'https://slack.com/api', overwrite: true },
      { key: 'SLACK_WORKSPACE_ID', value: '' },
      { key: 'SLACK_ALLOWED_CHANNEL_IDS', value: '' },
      { key: 'SLACK_STATUS_FILE', value: path.join(root, 'data', 'runtime', 'slack-status.json') },
    ],
    directories: (root) => [path.join(root, 'data', 'runtime')],
    nextSteps: (webhookUrl) => [
      'Create the Slack app and generate bot token plus signing secret.',
      webhookUrl ? `Point Slack to ${webhookUrl}.`
        : 'Configure ZAVORTH_PUBLIC_BASE_URL before registering the Slack webhook.',
      'Run npm run test:channels:smoke to validate auth and webhook.',
    ],
  };
}

function buildSlackLocalModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: ['SLACK_ENABLED', 'SLACK_ALLOWED_CHANNEL_IDS'],
    recommendedMode: 'local',
    webhookPath: null,
    summary: 'Slack local transport prepares the channel for local smoke checks and Channel Mesh without a live webhook.',
    scaffoldEntries: (root) => [
      { key: 'SLACK_ENABLED', value: 'true', overwrite: true },
      { key: 'SLACK_TRANSPORT', value: 'local', overwrite: true },
      { key: 'SLACK_WORKSPACE_ID', value: '' },
      { key: 'SLACK_ALLOWED_CHANNEL_IDS', value: '' },
      { key: 'SLACK_OUTBOX_DIR', value: path.join(root, 'data', 'slack-bridge', 'outbox') },
      { key: 'SLACK_STATUS_FILE', value: path.join(root, 'data', 'runtime', 'slack-status.json') },
    ],
    directories: (root) => [
      path.join(root, 'data', 'slack-bridge', 'outbox'),
      path.join(root, 'data', 'runtime'),
    ],
    nextSteps: () => [
      'Use this mode to prepare Slack for the mesh before connecting the real app.',
      'Fill allowed channels to make the local smoke check more faithful.',
      'Run npm run test:channels:smoke to validate the Slack local transport snapshot.',
    ],
  };
}

function buildSignalModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: ['SIGNAL_ENABLED', 'SIGNAL_CLI_PATH', 'SIGNAL_ACCOUNT_NUMBER', 'SIGNAL_ALLOWED_RECIPIENTS'],
    recommendedMode: 'signal-cli',
    webhookPath: null,
    summary: 'Signal uses a local signal-cli/JSON-RPC bridge with a dedicated account and allowlist.',
    scaffoldEntries: (root) => [
      { key: 'SIGNAL_ENABLED', value: 'false', overwrite: true },
      { key: 'SIGNAL_TRANSPORT', value: 'signal-cli', overwrite: true },
      { key: 'SIGNAL_CLI_PATH', value: 'signal-cli' },
      { key: 'SIGNAL_JSONRPC_URL', value: '' },
      { key: 'SIGNAL_ACCOUNT_NUMBER', value: '' },
      { key: 'SIGNAL_ALLOWED_RECIPIENTS', value: '' },
      { key: 'SIGNAL_OUTBOX_DIR', value: path.join(root, 'data', 'signal-bridge', 'outbox') },
      { key: 'SIGNAL_STATUS_FILE', value: path.join(root, 'data', 'runtime', 'signal-bridge-status.json') },
      { key: 'ZAVORTH_CHANNEL_POLICY_SIGNAL_OPEN', value: 'false', overwrite: true },
      { key: 'ZAVORTH_CHANNEL_POLICY_SIGNAL_ALLOWED', value: '' },
    ],
    directories: (root) => [
      path.join(root, 'data', 'signal-bridge', 'outbox'),
      path.join(root, 'data', 'runtime'),
    ],
    nextSteps: () => [
      'Install and register a dedicated account in signal-cli before using the channel.',
      'Fill SIGNAL_ACCOUNT_NUMBER and SIGNAL_ALLOWED_RECIPIENTS.',
      'Keep the allowlist closed; Signal has no official Bot API for this flow.',
      'Run npm run test:channels:smoke to validate the local doctor.',
    ],
  };
}

function buildIMessageModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: ['IMESSAGE_ENABLED', 'IMESSAGE_NODE_ID', 'IMESSAGE_ALLOWED_RECIPIENTS'],
    recommendedMode: 'mac-bridge',
    webhookPath: null,
    summary: 'iMessage uses an experimental Mac bridge through Node Mesh/macOS, starting in read-only mode.',
    scaffoldEntries: (root) => [
      { key: 'IMESSAGE_ENABLED', value: 'false', overwrite: true },
      { key: 'IMESSAGE_BRIDGE_MODE', value: 'mac-bridge', overwrite: true },
      { key: 'IMESSAGE_NODE_ID', value: '' },
      { key: 'IMESSAGE_BRIDGE_SCRIPT', value: '' },
      { key: 'IMESSAGE_ALLOWED_RECIPIENTS', value: '' },
      { key: 'IMESSAGE_READ_ONLY', value: 'true', overwrite: true },
      { key: 'IMESSAGE_OUTBOX_DIR', value: path.join(root, 'data', 'imessage-bridge', 'outbox') },
      { key: 'IMESSAGE_STATUS_FILE', value: path.join(root, 'data', 'runtime', 'imessage-bridge-status.json') },
      { key: 'ZAVORTH_CHANNEL_POLICY_IMESSAGE_OPEN', value: 'false', overwrite: true },
      { key: 'ZAVORTH_CHANNEL_POLICY_IMESSAGE_ALLOWED', value: '' },
    ],
    directories: (root) => [
      path.join(root, 'data', 'imessage-bridge', 'outbox'),
      path.join(root, 'data', 'runtime'),
    ],
    nextSteps: () => [
      'Start a macOS Node Host and bind IMESSAGE_NODE_ID before sending messages.',
      'Start with IMESSAGE_READ_ONLY=true to validate inbound flow and observability.',
      'Fill IMESSAGE_ALLOWED_RECIPIENTS and require approval before sending.',
      'Run npm run test:channels:smoke to validate the local doctor.',
    ],
  };
}

function buildTeamsModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: ['TEAMS_ENABLED', 'TEAMS_APP_ID', 'TEAMS_TENANT_ID', 'TEAMS_ALLOWED_CONVERSATION_IDS'],
    recommendedMode: 'graph-bot',
    webhookPath: '/api/webhooks/teams',
    summary: 'Teams is prepared for Microsoft Graph/Bot Framework with tenant and allowed conversations.',
    scaffoldEntries: (root) => [
      { key: 'TEAMS_ENABLED', value: 'false', overwrite: true },
      { key: 'TEAMS_TRANSPORT', value: 'graph-bot', overwrite: true },
      { key: 'TEAMS_APP_ID', value: '' },
      { key: 'TEAMS_APP_PASSWORD', value: '' },
      { key: 'TEAMS_CLIENT_SECRET', value: '' },
      { key: 'TEAMS_TENANT_ID', value: '' },
      { key: 'TEAMS_ALLOWED_CONVERSATION_IDS', value: '' },
      { key: 'TEAMS_STATUS_FILE', value: path.join(root, 'data', 'runtime', 'teams-status.json') },
      { key: 'ZAVORTH_CHANNEL_POLICY_TEAMS_OPEN', value: 'false', overwrite: true },
      { key: 'ZAVORTH_CHANNEL_POLICY_TEAMS_ALLOWED', value: '' },
    ],
    directories: (root) => [path.join(root, 'data', 'runtime')],
    nextSteps: (webhookUrl) => [
      'Create an Azure app/bot and fill app id, tenant id, and secret.',
      webhookUrl ? `Point Bot Framework to ${webhookUrl}.`
        : 'Configure ZAVORTH_PUBLIC_BASE_URL before publishing the Teams webhook.',
      'Fill TEAMS_ALLOWED_CONVERSATION_IDS before enabling rollout.',
      'Run npm run test:channels:smoke to validate the local doctor.',
    ],
  };
}

function buildEmailModeDefinition(): ChannelModeDefinition {
  return {
    requiredEnvKeys: ['EMAIL_ENABLED', 'EMAIL_ALLOWED_RECIPIENTS'],
    recommendedMode: 'local-outbox',
    webhookPath: null,
    summary: 'Email uses local-outbox or SMTP/IMAP as a universal fallback for notifications and approvals.',
    scaffoldEntries: (root) => [
      { key: 'EMAIL_ENABLED', value: 'true', overwrite: true },
      { key: 'EMAIL_TRANSPORT', value: 'local-outbox', overwrite: true },
      { key: 'EMAIL_SMTP_HOST', value: '' },
      { key: 'EMAIL_SMTP_PORT', value: '587', overwrite: true },
      { key: 'EMAIL_SMTP_USER', value: '' },
      { key: 'EMAIL_SMTP_PASS', value: '' },
      { key: 'EMAIL_IMAP_HOST', value: '' },
      { key: 'EMAIL_ALLOWED_RECIPIENTS', value: '' },
      { key: 'EMAIL_OUTBOX_DIR', value: path.join(root, 'data', 'email-bridge', 'outbox') },
      { key: 'EMAIL_STATUS_FILE', value: path.join(root, 'data', 'runtime', 'email-status.json') },
      { key: 'ZAVORTH_CHANNEL_POLICY_EMAIL_OPEN', value: 'false', overwrite: true },
      { key: 'ZAVORTH_CHANNEL_POLICY_EMAIL_ALLOWED', value: '' },
    ],
    directories: (root) => [
      path.join(root, 'data', 'email-bridge', 'outbox'),
      path.join(root, 'data', 'runtime'),
    ],
    nextSteps: () => [
      'Fill EMAIL_ALLOWED_RECIPIENTS to enable the local-outbox fallback.',
      'Configure SMTP when you want real outbound delivery beyond local outbox.',
      'Configure IMAP later if you want approvals by email reply.',
      'Run npm run test:channels:smoke to validate the local doctor.',
    ],
  };
}

export const telegramChannelScaffoldStrategy: ChannelScaffoldStrategy = {
  channelId: 'telegram',
  modes: ['native'],
  recommendedMode: 'native',
  detectCurrentMode: detectTelegramCurrentMode,
  buildModeDefinition: () => buildTelegramModeDefinition(),
};

export const discordChannelScaffoldStrategy: ChannelScaffoldStrategy = {
  channelId: 'discord',
  modes: ['native', 'bridge'],
  recommendedMode: 'native',
  detectCurrentMode: detectDiscordCurrentMode,
  buildModeDefinition: (mode) => (mode === 'native'
    ? buildDiscordNativeModeDefinition()
    : mode === 'bridge'
      ? buildDiscordBridgeModeDefinition()
      : buildWhatsAppLocalModeDefinition()),
};

export const whatsappChannelScaffoldStrategy: ChannelScaffoldStrategy = {
  channelId: 'whatsapp',
  modes: ['stub', 'local', 'cloud-api', 'baileys'],
  recommendedMode: 'local',
  detectCurrentMode: detectWhatsAppCurrentMode,
  buildModeDefinition: (mode) => (mode === 'cloud-api'
    ? buildWhatsAppCloudApiModeDefinition()
    : mode === 'baileys'
      ? buildWhatsAppBaileysModeDefinition()
      : buildWhatsAppLocalModeDefinition()),
};

export const instagramChannelScaffoldStrategy: ChannelScaffoldStrategy = {
  channelId: 'instagram',
  modes: ['stub', 'local', 'meta-messaging'],
  recommendedMode: 'local',
  detectCurrentMode: detectInstagramCurrentMode,
  buildModeDefinition: (mode) => (mode === 'meta-messaging'
    ? buildInstagramMetaMessagingModeDefinition()
    : buildInstagramLocalModeDefinition(mode === 'stub')),
};

export const slackChannelScaffoldStrategy: ChannelScaffoldStrategy = {
  channelId: 'slack',
  modes: ['stub', 'local', 'native'],
  recommendedMode: 'local',
  detectCurrentMode: detectSlackCurrentMode,
  buildModeDefinition: (mode) => (mode === 'native'
    ? buildSlackNativeModeDefinition()
    : buildSlackLocalModeDefinition()),
};

export const signalChannelScaffoldStrategy: ChannelScaffoldStrategy = {
  channelId: 'signal',
  modes: ['signal-cli'],
  recommendedMode: 'signal-cli',
  detectCurrentMode: detectSignalCurrentMode,
  buildModeDefinition: () => buildSignalModeDefinition(),
};

export const imessageChannelScaffoldStrategy: ChannelScaffoldStrategy = {
  channelId: 'imessage',
  modes: ['mac-bridge'],
  recommendedMode: 'mac-bridge',
  detectCurrentMode: detectIMessageCurrentMode,
  buildModeDefinition: () => buildIMessageModeDefinition(),
};

export const teamsChannelScaffoldStrategy: ChannelScaffoldStrategy = {
  channelId: 'teams',
  modes: ['graph-bot'],
  recommendedMode: 'graph-bot',
  detectCurrentMode: detectTeamsCurrentMode,
  buildModeDefinition: () => buildTeamsModeDefinition(),
};

export const emailChannelScaffoldStrategy: ChannelScaffoldStrategy = {
  channelId: 'email',
  modes: ['local-outbox', 'smtp-imap'],
  recommendedMode: 'local-outbox',
  detectCurrentMode: detectEmailCurrentMode,
  buildModeDefinition: () => buildEmailModeDefinition(),
};

// Generic fallback for channels without a dedicated strategy; preserves the
// historical service default (WhatsApp local-style detection and recipe).
export const defaultChannelScaffoldStrategy: ChannelScaffoldStrategy = {
  channelId: null,
  modes: ['stub', 'local', 'cloud-api', 'baileys'],
  recommendedMode: 'local',
  detectCurrentMode: detectWhatsAppCurrentMode,
  buildModeDefinition: () => buildWhatsAppLocalModeDefinition(),
};

export const CHANNEL_SCAFFOLD_STRATEGIES: readonly ChannelScaffoldStrategy[] = [
  telegramChannelScaffoldStrategy,
  discordChannelScaffoldStrategy,
  whatsappChannelScaffoldStrategy,
  instagramChannelScaffoldStrategy,
  slackChannelScaffoldStrategy,
  signalChannelScaffoldStrategy,
  imessageChannelScaffoldStrategy,
  teamsChannelScaffoldStrategy,
  emailChannelScaffoldStrategy,
];
