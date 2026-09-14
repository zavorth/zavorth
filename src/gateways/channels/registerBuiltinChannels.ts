import type { ChannelGatewayRegistry, SurfacePlatformDescriptor, SurfaceReadinessResult } from '../ChannelGatewayRegistry.js';

export const telegramDescriptor: SurfacePlatformDescriptor = {
  id: 'telegram',
  label: 'Telegram',
  isPublicSurface: true,
  maxMessageLength: 4096,
  supportsMedia: true,
  supportsInteractiveApprovals: true,
  transportType: 'native-api',
  probeReadiness: (env = process.env) => {
    const hasToken = Boolean(env.TELEGRAM_BOT_TOKEN);
    const hasAllowlist = Boolean(env.TELEGRAM_ALLOWED_USER_IDS);
    return {
      ready: hasToken && hasAllowlist,
      status: hasToken && hasAllowlist ? 'pass' : 'warn',
      reason: hasToken
        ? hasAllowlist ? 'Telegram token and user allowlist detected.' : 'Telegram token detected without user allowlist.'
        : 'Telegram is not configured.',
      impact: hasToken && hasAllowlist
        ? 'Remote ChatOps can be used with an operator boundary.'
        : 'Telegram should not be treated as ready for safe daily use yet.',
      mode: hasToken ? (hasAllowlist ? 'live' : 'degraded') : 'unavailable',
      fixCommand: 'zavorth channels telegram',
    } as SurfaceReadinessResult & { impact?: string };
  },
};

export const discordDescriptor: SurfacePlatformDescriptor = {
  id: 'discord',
  label: 'Discord',
  isPublicSurface: true,
  maxMessageLength: 2000,
  supportsMedia: true,
  supportsInteractiveApprovals: true,
  transportType: 'webhook',
  probeReadiness: (env = process.env) => {
    const hasBot = Boolean(env.DISCORD_BOT_TOKEN);
    const hasHook = Boolean(env.DISCORD_WEBHOOK_URL);
    return {
      ready: hasBot || hasHook,
      status: hasBot || hasHook ? 'pass' : 'warn',
      reason: hasBot ? 'Discord bot token configured.' : hasHook ? 'Discord webhook configured.' : 'DEGRADED: file-outbox only, no live bridge consumer.',
      mode: hasBot || hasHook ? 'live' : 'degraded',
      fixCommand: 'zavorth channels discord',
    };
  },
};

export const whatsappDescriptor: SurfacePlatformDescriptor = {
  id: 'whatsapp',
  label: 'WhatsApp',
  isPublicSurface: true,
  maxMessageLength: 4096,
  supportsMedia: true,
  supportsInteractiveApprovals: false,
  transportType: 'bridge-http',
  probeReadiness: (env = process.env) => {
    const hasBridge = Boolean(env.WHATSAPP_BRIDGE_URL || env.WHATSAPP_WEBHOOK_URL || env.WHATSAPP_API_KEY);
    return {
      ready: hasBridge,
      status: hasBridge ? 'pass' : 'warn',
      reason: hasBridge ? 'WhatsApp bridge configured.' : 'DEGRADED: file-outbox only, no live bridge consumer.',
      mode: hasBridge ? 'live' : 'degraded',
      fixCommand: 'zavorth channels whatsapp',
    };
  },
};

export const slackDescriptor: SurfacePlatformDescriptor = {
  id: 'slack',
  label: 'Slack',
  isPublicSurface: true,
  maxMessageLength: 4000,
  supportsMedia: true,
  supportsInteractiveApprovals: true,
  transportType: 'native-api',
  probeReadiness: (env = process.env) => {
    const hasHook = Boolean(env.SLACK_WEBHOOK_URL || env.SLACK_BOT_TOKEN);
    return {
      ready: hasHook,
      status: hasHook ? 'pass' : 'warn',
      reason: hasHook ? 'Slack webhook or bot token configured.' : 'DEGRADED: file-outbox only, no live bridge consumer.',
      mode: hasHook ? 'live' : 'degraded',
      fixCommand: 'zavorth channels slack',
    };
  },
};

export const signalDescriptor: SurfacePlatformDescriptor = {
  id: 'signal',
  label: 'Signal',
  isPublicSurface: true,
  maxMessageLength: 4096,
  supportsMedia: true,
  supportsInteractiveApprovals: false,
  transportType: 'bridge-http',
  probeReadiness: (env = process.env) => {
    const hasSignal = Boolean((env.SIGNAL_JSONRPC_URL || env.SIGNAL_CLI_PATH) && env.SIGNAL_ACCOUNT_NUMBER);
    return {
      ready: hasSignal,
      status: hasSignal ? 'pass' : 'warn',
      reason: hasSignal ? 'Signal RPC or CLI configured.' : 'DEGRADED: file-outbox only, no live bridge consumer.',
      mode: hasSignal ? 'live' : 'degraded',
      fixCommand: 'zavorth channels signal',
    };
  },
};

export const imessageDescriptor: SurfacePlatformDescriptor = {
  id: 'imessage',
  label: 'iMessage',
  isPublicSurface: true,
  maxMessageLength: 4000,
  supportsMedia: true,
  supportsInteractiveApprovals: false,
  transportType: 'bridge-http',
  probeReadiness: (env = process.env) => {
    const hasBridge = Boolean(env.IMESSAGE_BRIDGE_URL || env.IMESSAGE_SCRIPT_PATH);
    return {
      ready: hasBridge,
      status: hasBridge ? 'pass' : 'warn',
      reason: hasBridge ? 'iMessage bridge configured.' : 'DEGRADED: file-outbox only, no live bridge consumer.',
      mode: hasBridge ? 'live' : 'degraded',
      fixCommand: 'zavorth channels imessage',
    };
  },
};

export const teamsDescriptor: SurfacePlatformDescriptor = {
  id: 'teams',
  label: 'Microsoft Teams',
  isPublicSurface: true,
  maxMessageLength: 4000,
  supportsMedia: true,
  supportsInteractiveApprovals: true,
  transportType: 'webhook',
  probeReadiness: (env = process.env) => {
    const hasHook = Boolean(env.TEAMS_WEBHOOK_URL || env.MSTEAMS_WEBHOOK_URL || env.TEAMS_APP_ID);
    return {
      ready: hasHook,
      status: hasHook ? 'pass' : 'warn',
      reason: hasHook ? 'Teams webhook or App ID configured.' : 'DEGRADED: file-outbox only, no live bridge consumer.',
      mode: hasHook ? 'live' : 'degraded',
      fixCommand: 'zavorth channels teams',
    };
  },
};

export const emailDescriptor: SurfacePlatformDescriptor = {
  id: 'email',
  label: 'Email',
  isPublicSurface: true,
  maxMessageLength: 65535,
  supportsMedia: true,
  supportsInteractiveApprovals: false,
  transportType: 'native-api',
  probeReadiness: (env = process.env) => {
    const hasEmail = Boolean(env.SMTP_HOST || env.EMAIL_SMTP_HOST || env.EMAIL_IMAP_HOST);
    return {
      ready: hasEmail,
      status: hasEmail ? 'pass' : 'warn',
      reason: hasEmail ? 'Email SMTP/IMAP configured.' : 'DEGRADED: file-outbox only, no live bridge consumer.',
      mode: hasEmail ? 'live' : 'degraded',
      fixCommand: 'zavorth channels email',
    };
  },
};

export const instagramDescriptor: SurfacePlatformDescriptor = {
  id: 'instagram',
  label: 'Instagram',
  isPublicSurface: true,
  maxMessageLength: 1000,
  supportsMedia: true,
  supportsInteractiveApprovals: false,
  transportType: 'native-api',
  probeReadiness: (env = process.env) => {
    const hasToken = Boolean(env.INSTAGRAM_ACCESS_TOKEN);
    return {
      ready: hasToken,
      status: hasToken ? 'pass' : 'warn',
      reason: hasToken ? 'Instagram access token configured.' : 'DEGRADED: file-outbox only, no live bridge consumer.',
      mode: hasToken ? 'live' : 'degraded',
      fixCommand: 'zavorth channels instagram',
    };
  },
};

export const cliDescriptor: SurfacePlatformDescriptor = {
  id: 'cli',
  label: 'CLI',
  isPublicSurface: false,
  maxMessageLength: 100000,
  supportsMedia: false,
  supportsInteractiveApprovals: true,
  probeReadiness: () => ({
    ready: true,
    status: 'pass',
    reason: 'CLI local terminal surface is ready.',
    mode: 'live',
    fixCommand: null,
  }),
};

export const webDescriptor: SurfacePlatformDescriptor = {
  id: 'web',
  label: 'Web',
  isPublicSurface: false,
  maxMessageLength: 100000,
  supportsMedia: true,
  supportsInteractiveApprovals: true,
  probeReadiness: () => ({
    ready: true,
    status: 'pass',
    reason: 'Web interface surface is ready.',
    mode: 'live',
    fixCommand: null,
  }),
};

export const BUILTIN_SURFACE_DESCRIPTORS: readonly SurfacePlatformDescriptor[] = [
  telegramDescriptor,
  discordDescriptor,
  whatsappDescriptor,
  slackDescriptor,
  signalDescriptor,
  imessageDescriptor,
  teamsDescriptor,
  emailDescriptor,
  instagramDescriptor,
  cliDescriptor,
  webDescriptor,
];

export function registerBuiltinChannelDescriptors(registry: ChannelGatewayRegistry): void {
  for (const descriptor of BUILTIN_SURFACE_DESCRIPTORS) {
    registry.registerPlatformDescriptor(descriptor);
  }
}
