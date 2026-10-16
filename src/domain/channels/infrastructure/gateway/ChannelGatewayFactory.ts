import { config } from '../../../../config/index.js';
import { PLATFORM_KEYS } from '../../../../contracts/core/PlatformContract.js';
import { GatewayEventBus } from '../../../../gateways/events/GatewayEventBus.js';
import { ChannelPolicyManager } from '../../../../channels/policies/ChannelPolicyManager.js';
import { normalizeChannelId } from '../../../../channels/normalizeChannelId.js';
import { SecurityAuditLogger } from '../../../../domain/security/application/services/SecurityAuditLogger.js';
import { LogRepository } from '../../../../storage/LogRepository.js';
import type { WebhookGateway, WebhookGatewayOptions } from '../../../../gateways/WebhookGateway.js';
import { ChannelGatewayRegistry } from '../../../../gateways/ChannelGatewayRegistry.js';
import { MatrixGateway } from '../../../../gateways/channels/simple/MatrixGateway.js';
import { LineGateway } from '../../../../gateways/channels/simple/LineGateway.js';
import { GoogleChatGateway } from '../../../../gateways/channels/simple/GoogleChatGateway.js';
import { FeishuGateway } from '../../../../gateways/channels/simple/FeishuGateway.js';
import { IrcGateway } from '../../../../gateways/channels/simple/IrcGateway.js';
import { QQGateway } from '../../../../gateways/channels/simple/QQGateway.js';
import { ZaloGateway } from '../../../../gateways/channels/simple/ZaloGateway.js';
import { WeComGateway } from '../../../../gateways/channels/simple/WeComGateway.js';
import { WeixinGateway } from '../../../../gateways/channels/simple/WeixinGateway.js';
import { YuanbaoGateway } from '../../../../gateways/channels/simple/YuanbaoGateway.js';
import { SmsGateway } from '../../../../gateways/channels/simple/SmsGateway.js';
import { HomeAssistantGateway } from '../../../../gateways/channels/simple/HomeAssistantGateway.js';
import { VoiceCallGateway } from '../../../../gateways/channels/simple/VoiceCallGateway.js';
import { GoogleMeetGateway } from '../../../../gateways/channels/simple/GoogleMeetGateway.js';
import { TwitchGateway } from '../../../../gateways/channels/simple/TwitchGateway.js';
import { NextcloudTalkGateway } from '../../../../gateways/channels/simple/NextcloudTalkGateway.js';
import { MattermostGateway } from '../../../../gateways/channels/simple/MattermostGateway.js';
import { SynologyChatGateway } from '../../../../gateways/channels/simple/SynologyChatGateway.js';
import { ClickClackGateway } from '../../../../gateways/channels/simple/ClickClackGateway.js';
import { NostrGateway } from '../../../../gateways/channels/simple/NostrGateway.js';
import { TelegramGateway } from '../../../../domain/channels/infrastructure/transports/telegram/TelegramGateway.js';
import { DiscordGateway } from '../transports/discord/DiscordGateway.js';
import { SlackGateway } from '../transports/slack/SlackGateway.js';
import { WhatsAppGateway } from '../transports/whatsapp/WhatsAppGateway.js';
import { SignalGateway } from '../../../../gateways/channels/signal/SignalGateway.js';
import { IMessageGateway } from '../../../../gateways/channels/imessage/IMessageGateway.js';
import { TeamsGateway } from '../../../../gateways/channels/teams/TeamsGateway.js';
import { EmailGateway } from '../../../../gateways/channels/email/EmailGateway.js';
import { InstagramGateway } from '../../../../gateways/channels/instagram/InstagramGateway.js';
import { logger } from '../../../../logger.js';
import { applyLiveGatewayWebhookCompat } from '../../../../gateways/liveGatewayWebhookCompat.js';
import {
  listChannelGatewayModules,
  listChannelGatewayModuleIds,
  resolveChannelGatewayModule,
  type IChannelGatewayModule,
} from './ChannelGatewayModuleRegistry.js';

type GatewayClass = new (...args: any[]) => unknown;

type GatewayRegistration = {
  id: string;
  GatewayClass: GatewayClass;
  isConfigured: () => boolean;
};

type ChannelManifestEntry = Omit<GatewayRegistration, 'id'>;

const CHANNEL_MANIFEST: Record<string, ChannelManifestEntry> = {
  matrix: {
    GatewayClass: MatrixGateway,
    isConfigured: () => Boolean(String(config.matrixBaseUrl || '').trim() && String(config.matrixAccessToken || '').trim()),
  },
  line: {
    GatewayClass: LineGateway,
    isConfigured: () => Boolean(String(config.lineChannelAccessToken || '').trim()),
  },
  'google-chat': {
    GatewayClass: GoogleChatGateway,
    isConfigured: () => Boolean(String(config.googleChatWebhookUrl || '').trim() || String((config as Record<string, unknown>).googleChatSpaceId || '').trim()),
  },
  feishu: {
    GatewayClass: FeishuGateway,
    isConfigured: () => Boolean(String(config.feishuWebhookUrl || '').trim() || (String((config as Record<string, unknown>).feishuAppId || '').trim() && String((config as Record<string, unknown>).feishuAppSecret || '').trim())),
  },
  irc: {
    GatewayClass: IrcGateway,
    isConfigured: () => Boolean(String((config as Record<string, unknown>).ircServer || '').trim() && String((config as Record<string, unknown>).ircChannel || '').trim()),
  },
  qq: {
    GatewayClass: QQGateway,
    isConfigured: () => Boolean(String((config as Record<string, unknown>).qqBotAppId || '').trim() && String((config as Record<string, unknown>).qqBotToken || '').trim()),
  },
  zalo: {
    GatewayClass: ZaloGateway,
    isConfigured: () => Boolean(String((config as Record<string, unknown>).zaloBridgeUrl || '').trim() || String((config as Record<string, unknown>).zaloBridgeScript || '').trim()),
  },
  wecom: {
    GatewayClass: WeComGateway,
    isConfigured: () => Boolean(String(config.wecomWebhookUrl || '').trim() || (String((config as Record<string, unknown>).wecomCorpId || '').trim() && String((config as Record<string, unknown>).wecomCorpSecret || '').trim())),
  },
  weixin: {
    GatewayClass: WeixinGateway,
    isConfigured: () => Boolean(String(config.weixinBridgeUrl || '').trim() || String(config.weixinBridgeScript || '').trim()),
  },
  yuanbao: {
    GatewayClass: YuanbaoGateway,
    isConfigured: () => Boolean(String(config.yuanbaoBridgeUrl || '').trim() || String(config.yuanbaoBridgeScript || '').trim()),
  },
  sms: {
    GatewayClass: SmsGateway,
    isConfigured: () => Boolean((String(config.smsSendUrl || '').trim() || String(config.smsApiBaseUrl || '').trim()) && String(config.smsProviderToken || '').trim()),
  },
  'home-assistant': {
    GatewayClass: HomeAssistantGateway,
    isConfigured: () => Boolean(String(config.homeAssistantWebhookUrl || '').trim() || (String(config.homeAssistantUrl || '').trim() && String(config.homeAssistantToken || '').trim())),
  },
  'voice-call': {
    GatewayClass: VoiceCallGateway,
    isConfigured: () => Boolean(String(config.voiceCallBridgeUrl || '').trim() || String(config.voiceCallBridgeScript || '').trim()),
  },
  'google-meet': {
    GatewayClass: GoogleMeetGateway,
    isConfigured: () => Boolean(String(config.googleMeetBridgeUrl || '').trim() || String(config.googleMeetBridgeScript || '').trim()),
  },
  twitch: {
    GatewayClass: TwitchGateway,
    isConfigured: () => Boolean(String(config.twitchBridgeUrl || '').trim() || String(config.twitchWebhookUrl || '').trim() || String(config.twitchScriptPath || '').trim()),
  },
  'nextcloud-talk': {
    GatewayClass: NextcloudTalkGateway,
    isConfigured: () => Boolean(String(config.nextcloudTalkWebhookUrl || '').trim()),
  },
  mattermost: {
    GatewayClass: MattermostGateway,
    isConfigured: () => Boolean(String(config.mattermostWebhookUrl || '').trim()),
  },
  'synology-chat': {
    GatewayClass: SynologyChatGateway,
    isConfigured: () => Boolean(String(config.synologyChatWebhookUrl || '').trim()),
  },
  clickclack: {
    GatewayClass: ClickClackGateway,
    isConfigured: () => Boolean(String(config.clickclackWebhookUrl || '').trim()),
  },
  nostr: {
    GatewayClass: NostrGateway,
    isConfigured: () => Boolean(String(config.nostrBridgeUrl || '').trim()),
  },
  telegram: {
    GatewayClass: TelegramGateway,
    isConfigured: () => Boolean(String(config.telegramBotToken || '').trim() && String(config.telegramDefaultChatId || '').trim()),
  },
  discord: {
    GatewayClass: DiscordGateway,
    isConfigured: () => Boolean(String(config.discordWebhookUrl || '').trim() || String(config.discordBotToken || '').trim()),
  },
  slack: {
    GatewayClass: SlackGateway,
    isConfigured: () => Boolean(String(config.slackWebhookUrl || '').trim() || String(config.slackBotToken || '').trim()),
  },
  whatsapp: {
    GatewayClass: WhatsAppGateway,
    isConfigured: () => Boolean(String(config.whatsappBridgeUrl || '').trim() || String(config.whatsappWebhookUrl || '').trim()),
  },
  signal: {
    GatewayClass: SignalGateway,
    isConfigured: () => Boolean(String(config.signalJsonRpcUrl || '').trim() || String(config.signalCliPath || '').trim()),
  },
  imessage: {
    GatewayClass: IMessageGateway,
    isConfigured: () => Boolean(String(config.imessageBridgeUrl || '').trim() || String(config.imessageBridgeScript || '').trim()),
  },
  teams: {
    GatewayClass: TeamsGateway,
    isConfigured: () => Boolean(String(config.teamsWebhookUrl || '').trim()),
  },
  email: {
    GatewayClass: EmailGateway,
    isConfigured: () => Boolean(String(config.emailSmtpHost || '').trim() || String(config.emailImapHost || '').trim()),
  },
  instagram: {
    GatewayClass: InstagramGateway,
    isConfigured: () => Boolean(String(config.instagramAccessToken || '').trim()),
  },
};

function buildOrderIndex(keys: readonly string[]): Map<string, number> {
  return new Map(keys.map((key, index) => [key, index]));
}

const PLATFORM_ORDER = buildOrderIndex(PLATFORM_KEYS);

export const GATEWAY_REGISTRATIONS: GatewayRegistration[] = Object.keys(CHANNEL_MANIFEST)
  .sort((left, right) => (PLATFORM_ORDER.get(left) ?? Number.MAX_SAFE_INTEGER) - (PLATFORM_ORDER.get(right) ?? Number.MAX_SAFE_INTEGER))
  .map((id) => {
    const manifest = CHANNEL_MANIFEST[id];
    if (!manifest) {
      throw new Error(`ChannelGatewayFactory is missing a manifest entry for platform "${id}". Add it to CHANNEL_MANIFEST.`);
    }
    return { id, ...manifest };
  });

export class ChannelGatewayFactory {
  static createFromId(channelId: string, options?: Partial<WebhookGatewayOptions>): WebhookGateway | null {
    const normalized = normalizeChannelId(channelId);
    const module =
      resolveChannelGatewayModule(normalized) ??
      resolveChannelGatewayModule(String(channelId || '').trim().toLowerCase());
    if (module) {
      const baseOptions = ChannelGatewayFactory.buildBaseOptions(options);
      const gateway = module.createGateway(baseOptions) as unknown as Record<string, unknown>;
      ChannelGatewayFactory.enrichLiveGateway(gateway, module.id, baseOptions);
      return gateway as unknown as WebhookGateway;
    }

    const registration = GATEWAY_REGISTRATIONS.find((entry) => {
      const id = normalizeChannelId(entry.id);
      return id === normalized || entry.id === String(channelId || '').trim().toLowerCase();
    });
    if (!registration) {
      return null;
    }
    const baseOptions = ChannelGatewayFactory.buildBaseOptions(options);
    const gateway = new registration.GatewayClass(baseOptions) as Record<string, unknown>;
    ChannelGatewayFactory.enrichLiveGateway(gateway, registration.id, baseOptions);
    return gateway as unknown as WebhookGateway;
  }

  static createAll(options?: Partial<WebhookGatewayOptions>): ChannelGatewayRegistry {
    const registry = new ChannelGatewayRegistry();
    const baseOptions = ChannelGatewayFactory.buildBaseOptions(options);

    // Dynamic modules first
    for (const module of listChannelGatewayModules()) {
      try {
        const gateway = module.createGateway(baseOptions) as unknown as Record<string, unknown>;
        ChannelGatewayFactory.enrichLiveGateway(gateway, module.id, baseOptions);
        registry.registerGateway(gateway as never);
        if (module.descriptor) {
          registry.registerPlatformDescriptor(module.descriptor);
        }
      } catch (error: unknown) {
        logger.warn(`[ChannelGatewayFactory] creation failed for "${module.id}"`, error);
      }
    }

    // Static manifest channels
    for (const registration of GATEWAY_REGISTRATIONS) {
      if (registry.hasGateway(registration.id)) continue;
      try {
        const gateway = new registration.GatewayClass(baseOptions) as Record<string, unknown>;
        ChannelGatewayFactory.enrichLiveGateway(gateway, registration.id, baseOptions);
        registry.registerGateway(gateway as never);
      } catch (error: unknown) {
        logger.warn(`[ChannelGatewayFactory] creation failed for "${registration.id}"`, error);
      }
    }

    return registry;
  }

  static createConfigured(options?: Partial<WebhookGatewayOptions>): ChannelGatewayRegistry {
    const registry = new ChannelGatewayRegistry();
    const baseOptions = ChannelGatewayFactory.buildBaseOptions(options);

    for (const module of listChannelGatewayModules()) {
      if (!module.isConfigured()) continue;
      try {
        const gateway = module.createGateway(baseOptions) as unknown as Record<string, unknown>;
        ChannelGatewayFactory.enrichLiveGateway(gateway, module.id, baseOptions);
        registry.registerGateway(gateway as never);
        if (module.descriptor) {
          registry.registerPlatformDescriptor(module.descriptor);
        }
      } catch (error: unknown) {
        logger.warn(`[ChannelGatewayFactory] creation failed for "${module.id}"`, error);
      }
    }

    for (const registration of GATEWAY_REGISTRATIONS) {
      if (registry.hasGateway(registration.id)) continue;
      if (!registration.isConfigured()) continue;
      try {
        const gateway = new registration.GatewayClass(baseOptions) as Record<string, unknown>;
        ChannelGatewayFactory.enrichLiveGateway(gateway, registration.id, baseOptions);
        registry.registerGateway(gateway as never);
      } catch (error: unknown) {
        logger.warn(`[ChannelGatewayFactory] creation failed for "${registration.id}"`, error);
      }
    }

    return registry;
  }

  static listSupportedChannelIds(): string[] {
    const fromModules = listChannelGatewayModuleIds();
    const fromManifest = GATEWAY_REGISTRATIONS.map((entry) => entry.id);
    return Array.from(new Set([...fromManifest, ...fromModules]));
  }

  private static enrichLiveGateway(
    gateway: Record<string, unknown>,
    channelId: string,
    options: WebhookGatewayOptions,
  ): void {
    if (options.fetchImpl) {
      gateway.fetchImpl = options.fetchImpl;
    }
    if (options.outboxDir) {
      gateway.outboxDir = options.outboxDir;
    }
    if (options.statusFile) {
      gateway.statusFile = options.statusFile;
    }
    applyLiveGatewayWebhookCompat(gateway, channelId as never);
  }

  private static buildBaseOptions(overrides?: Partial<WebhookGatewayOptions>): WebhookGatewayOptions {
    return {
      eventBus: overrides?.eventBus || new GatewayEventBus(),
      policyManager: overrides?.policyManager || new ChannelPolicyManager(),
      auditLogger: overrides?.auditLogger || new SecurityAuditLogger(overrides?.logRepo || new LogRepository()),
      logRepo: overrides?.logRepo,
      now: overrides?.now,
      outboxDir: overrides?.outboxDir,
      statusFile: overrides?.statusFile,
      fetchImpl: overrides?.fetchImpl,
    };
  }
}
