import type { SurfacePlatformDescriptor, SurfaceReadinessResult } from '../../../../gateways/ChannelGatewayRegistry.js';
import { config } from '../../../../config/index.js';
import { DiscordBootPolicyService } from '../plugins/discord/DiscordBootPolicyService.js';
import { startWhatsAppBridgeSupervisorSidecar } from '../plugins/whatsapp/whatsappBridgeAutostart.js';
import { describeWhatsAppReadiness } from '../plugins/whatsapp/whatsappChannelContract.js';
import { getChannelSetupGuidanceRegistry } from '../../application/setup-guidance/ChannelSetupGuidanceRegistry.js';
import { telegramSetupGuidance } from '../plugins/telegram/telegramSetupGuidance.js';
import { discordSetupGuidance } from '../plugins/discord/discordSetupGuidance.js';
import { whatsappSetupGuidance } from '../plugins/whatsapp/whatsappSetupGuidance.js';
import { slackSetupGuidance } from '../plugins/slack/slackSetupGuidance.js';
import { signalSetupGuidance } from '../plugins/signal/signalSetupGuidance.js';
import { imessageSetupGuidance } from '../plugins/imessage/imessageSetupGuidance.js';
import { teamsSetupGuidance } from '../plugins/teams/teamsSetupGuidance.js';
import { emailSetupGuidance } from '../plugins/email/emailSetupGuidance.js';
import { instagramSetupGuidance } from '../plugins/instagram/instagramSetupGuidance.js';
import { webSetupGuidance } from '../adapters/webSetupGuidance.js';

const discordBootPolicy = new DiscordBootPolicyService();

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const telegramDescriptor: SurfacePlatformDescriptor = {
  id: 'telegram',
  label: 'Telegram',
  category: 'channels',
  riskPosture: 'external-gated',
  isPublicSurface: true,
  maxMessageLength: 4096,
  supportsMedia: true,
  supportsInteractiveApprovals: true,
  transportType: 'native-api',
  supportsMessageEditing: true,
  supportsDrafts: true,
  sensory: {
    modalities: ['streaming_text', 'interactive_cards', 'file_transfer', 'voice_duplex'],
  },
  boot: {
    progressStage: 'telegram-gateway',
  },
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

// Telegram declares its own setup guidance (env vars, apply copy, hints).
getChannelSetupGuidanceRegistry().register(telegramSetupGuidance);

export const discordDescriptor: SurfacePlatformDescriptor = {
  id: 'discord',
  label: 'Discord',
  category: 'channels',
  riskPosture: 'external-gated',
  isPublicSurface: true,
  maxMessageLength: 2000,
  supportsMedia: true,
  supportsInteractiveApprovals: true,
  transportType: 'webhook',
  supportsMessageEditing: true,
  supportsDrafts: true,
  sensory: {
    modalities: ['streaming_text', 'interactive_cards', 'file_transfer'],
  },
  boot: {
    onStartError: (error, context) => {
      const message = `Failed to start Discord gateway: ${describeError(error)}`;
      if (
        discordBootPolicy.shouldFailClosed({
          requiredOnBoot: config.discordRequiredOnBoot,
          nativeTokenConfigured: Boolean(config.discordBotToken),
          bridgeConfigured: config.discordBridgeEnabled,
        })
      ) {
        context.log('error', 'DiscordGateway', `${message} Boot is running in fail-closed mode.`);
        return 'fail-closed';
      }
      context.log('warn', 'DiscordGateway', message);
      return 'warn';
    },
  },
  probeReadiness: (env = process.env) => {
    const hasBot = Boolean(env.DISCORD_BOT_TOKEN);
    const hasHook = Boolean(env.DISCORD_WEBHOOK_URL);
    return {
      ready: hasBot || hasHook,
      status: hasBot || hasHook ? 'pass' : 'warn',
      reason: hasBot
        ? 'Discord bot token configured.'
        : hasHook
        ? 'Discord webhook configured.'
        : 'Discord is not configured (missing DISCORD_BOT_TOKEN or DISCORD_WEBHOOK_URL).',
      mode: hasBot || hasHook ? 'live' : 'unavailable',
      fixCommand: 'zavorth channels discord',
    };
  },
};

// Discord declares its own setup guidance (env vars, apply copy, hints).
getChannelSetupGuidanceRegistry().register(discordSetupGuidance);

export const whatsappDescriptor: SurfacePlatformDescriptor = {
  id: 'whatsapp',
  label: 'WhatsApp',
  category: 'channels',
  riskPosture: 'external-gated',
  isPublicSurface: true,
  maxMessageLength: 4096,
  supportsMedia: true,
  supportsInteractiveApprovals: false,
  transportType: 'bridge-http',
  sensory: {
    modalities: ['streaming_text', 'file_transfer', 'headless_signals'],
  },
  boot: {
    sidecars: [
      {
        id: 'whatsapp-bridge-supervisor',
        label: 'Baileys T2 bridge supervisor',
        start: (context) => startWhatsAppBridgeSupervisorSidecar(context.log),
      },
    ],
  },
  probeReadiness: (env = process.env) => {
    const readiness = describeWhatsAppReadiness(env);
    return {
      ready: readiness.ready,
      status: readiness.ready ? 'pass' : 'warn',
      reason: readiness.reason,
      mode: readiness.mode,
      fixCommand: 'zavorth channels whatsapp',
    };
  },
};

// WhatsApp declares its own setup guidance (env vars, apply copy, hints).
getChannelSetupGuidanceRegistry().register(whatsappSetupGuidance);

export const slackDescriptor: SurfacePlatformDescriptor = {
  id: 'slack',
  label: 'Slack',
  category: 'channels',
  riskPosture: 'external-gated',
  isPublicSurface: true,
  maxMessageLength: 4000,
  supportsMedia: true,
  supportsInteractiveApprovals: true,
  transportType: 'native-api',
  supportsMessageEditing: true,
  supportsDrafts: true,
  sensory: {
    modalities: ['streaming_text', 'file_transfer', 'headless_signals'],
  },
  probeReadiness: (env = process.env) => {
    const hasHook = Boolean(env.SLACK_WEBHOOK_URL || env.SLACK_BOT_TOKEN);
    return {
      ready: hasHook,
      status: hasHook ? 'pass' : 'warn',
      reason: hasHook
        ? 'Slack webhook or bot token configured.'
        : 'Slack is not configured (missing SLACK_WEBHOOK_URL or SLACK_BOT_TOKEN).',
      mode: hasHook ? 'live' : 'unavailable',
      fixCommand: 'zavorth channels slack',
    };
  },
};

// Slack declares its own setup guidance (env vars, apply copy, hints).
getChannelSetupGuidanceRegistry().register(slackSetupGuidance);

export const signalDescriptor: SurfacePlatformDescriptor = {
  id: 'signal',
  label: 'Signal',
  category: 'channels',
  riskPosture: 'external-gated',
  isPublicSurface: true,
  maxMessageLength: 4096,
  supportsMedia: true,
  supportsInteractiveApprovals: false,
  transportType: 'bridge-http',
  sensory: {
    modalities: ['streaming_text', 'file_transfer', 'headless_signals'],
  },
  probeReadiness: (env = process.env) => {
    const hasSignal = Boolean((env.SIGNAL_JSONRPC_URL || env.SIGNAL_CLI_PATH) && env.SIGNAL_ACCOUNT_NUMBER);
    return {
      ready: hasSignal,
      status: hasSignal ? 'pass' : 'warn',
      reason: hasSignal
        ? 'Signal RPC or CLI configured.'
        : 'Signal is not configured (missing SIGNAL_JSONRPC_URL or SIGNAL_ACCOUNT_NUMBER).',
      mode: hasSignal ? 'live' : 'unavailable',
      fixCommand: 'zavorth channels signal',
    };
  },
};

// Signal declares its own setup guidance (env vars, apply copy, hints).
getChannelSetupGuidanceRegistry().register(signalSetupGuidance);

export const imessageDescriptor: SurfacePlatformDescriptor = {
  id: 'imessage',
  label: 'iMessage',
  category: 'channels',
  riskPosture: 'external-gated',
  isPublicSurface: true,
  maxMessageLength: 4000,
  supportsMedia: true,
  supportsInteractiveApprovals: false,
  transportType: 'bridge-http',
  sensory: {
    modalities: ['streaming_text', 'file_transfer', 'headless_signals'],
  },
  probeReadiness: (env = process.env) => {
    const hasBridge = Boolean(env.IMESSAGE_BRIDGE_URL || env.IMESSAGE_SCRIPT_PATH);
    return {
      ready: hasBridge,
      status: hasBridge ? 'pass' : 'warn',
      reason: hasBridge
        ? 'iMessage bridge configured.'
        : 'iMessage is not configured (missing IMESSAGE_BRIDGE_URL or IMESSAGE_SCRIPT_PATH).',
      mode: hasBridge ? 'live' : 'unavailable',
      fixCommand: 'zavorth channels imessage',
    };
  },
};

// iMessage declares its own setup guidance (env vars, apply copy, hints).
getChannelSetupGuidanceRegistry().register(imessageSetupGuidance);

export const teamsDescriptor: SurfacePlatformDescriptor = {
  id: 'teams',
  label: 'Microsoft Teams',
  category: 'channels',
  riskPosture: 'external-gated',
  isPublicSurface: true,
  maxMessageLength: 4000,
  supportsMedia: true,
  supportsInteractiveApprovals: true,
  transportType: 'webhook',
  supportsMessageEditing: true,
  sensory: {
    modalities: ['streaming_text', 'file_transfer', 'headless_signals'],
  },
  probeReadiness: (env = process.env) => {
    const hasHook = Boolean(env.TEAMS_WEBHOOK_URL || env.MSTEAMS_WEBHOOK_URL || env.TEAMS_APP_ID);
    return {
      ready: hasHook,
      status: hasHook ? 'pass' : 'warn',
      reason: hasHook
        ? 'Teams webhook or App ID configured.'
        : 'Microsoft Teams is not configured (missing TEAMS_WEBHOOK_URL or TEAMS_APP_ID).',
      mode: hasHook ? 'live' : 'unavailable',
      fixCommand: 'zavorth channels teams',
    };
  },
};

// Teams declares its own setup guidance (env vars, apply copy, hints).
getChannelSetupGuidanceRegistry().register(teamsSetupGuidance);

export const emailDescriptor: SurfacePlatformDescriptor = {
  id: 'email',
  label: 'Email',
  category: 'channels',
  riskPosture: 'external-gated',
  isPublicSurface: true,
  maxMessageLength: 65535,
  supportsMedia: true,
  supportsInteractiveApprovals: false,
  transportType: 'native-api',
  sensory: {
    modalities: ['streaming_text', 'file_transfer', 'headless_signals'],
  },
  probeReadiness: (env = process.env) => {
    const hasEmail = Boolean(env.SMTP_HOST || env.EMAIL_SMTP_HOST || env.EMAIL_IMAP_HOST);
    return {
      ready: hasEmail,
      status: hasEmail ? 'pass' : 'warn',
      reason: hasEmail
        ? 'Email SMTP/IMAP configured.'
        : 'Email is not configured (missing SMTP_HOST or EMAIL_SMTP_HOST).',
      mode: hasEmail ? 'live' : 'unavailable',
      fixCommand: 'zavorth channels email',
    };
  },
};

// Email declares its own setup guidance (env vars, apply copy, hints).
getChannelSetupGuidanceRegistry().register(emailSetupGuidance);

export const instagramDescriptor: SurfacePlatformDescriptor = {
  id: 'instagram',
  label: 'Instagram',
  category: 'channels',
  riskPosture: 'external-gated',
  isPublicSurface: true,
  maxMessageLength: 1000,
  supportsMedia: true,
  supportsInteractiveApprovals: false,
  transportType: 'native-api',
  sensory: {
    modalities: ['streaming_text', 'file_transfer', 'headless_signals'],
  },
  probeReadiness: (env = process.env) => {
    const hasToken = Boolean(env.INSTAGRAM_ACCESS_TOKEN);
    return {
      ready: hasToken,
      status: hasToken ? 'pass' : 'warn',
      reason: hasToken
        ? 'Instagram access token configured.'
        : 'Instagram is not configured (missing INSTAGRAM_ACCESS_TOKEN).',
      mode: hasToken ? 'live' : 'unavailable',
      fixCommand: 'zavorth channels instagram',
    };
  },
};

// Instagram declares its own setup guidance (env vars, apply copy, hints).
getChannelSetupGuidanceRegistry().register(instagramSetupGuidance);

export const cliDescriptor: SurfacePlatformDescriptor = {
  id: 'cli',
  label: 'CLI',
  category: 'channels',
  riskPosture: 'safe-read',
  isPublicSurface: false,
  maxMessageLength: 100000,
  supportsMedia: false,
  supportsInteractiveApprovals: true,
  sensory: {
    modalities: ['streaming_text', 'headless_signals'],
  },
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
  category: 'channels',
  riskPosture: 'safe-read',
  isPublicSurface: false,
  maxMessageLength: 100000,
  supportsMedia: true,
  supportsInteractiveApprovals: true,
  sensory: {
    modalities: ['streaming_text', 'interactive_cards', 'file_transfer', 'rich_canvas'],
  },
  probeReadiness: () => ({
    ready: true,
    status: 'pass',
    reason: 'Web interface surface is ready.',
    mode: 'live',
    fixCommand: null,
  }),
};

// Web declares its own setup guidance (action hints; no setup env vars).
getChannelSetupGuidanceRegistry().register(webSetupGuidance);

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

