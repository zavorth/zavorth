/**
 * Canonical self-registration for the simple gateway family (plugin form,
 * P8/S2: kit-based). One plugin package, twenty lightweight webhook channels —
 * each declared ONCE through the channel kit with ONLY its unique delta (the
 * inbound payload mapping); the kit absorbs the lifecycle boilerplate.
 */

import { config } from '../../../../../config/index.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineWebhookChannel } from '../../../application/plugins/defineWebhookChannel.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { MatrixGateway } from './MatrixGateway.js';
import { LineGateway } from './LineGateway.js';
import { GoogleChatGateway } from './GoogleChatGateway.js';
import { FeishuGateway } from './FeishuGateway.js';
import { IrcGateway } from './IrcGateway.js';
import { QQGateway } from './QQGateway.js';
import { ZaloGateway } from './ZaloGateway.js';
import { WeComGateway } from './WeComGateway.js';
import { WeixinGateway } from './WeixinGateway.js';
import { YuanbaoGateway } from './YuanbaoGateway.js';
import { SmsGateway } from './SmsGateway.js';
import { HomeAssistantGateway } from './HomeAssistantGateway.js';
import { VoiceCallGateway } from './VoiceCallGateway.js';
import { GoogleMeetGateway } from './GoogleMeetGateway.js';
import { TwitchGateway } from './TwitchGateway.js';
import { NextcloudTalkGateway } from './NextcloudTalkGateway.js';
import { SynologyChatGateway } from './SynologyChatGateway.js';
import { ClickClackGateway } from './ClickClackGateway.js';
import { NostrGateway } from './NostrGateway.js';

// ── Mattermost (P8/S2.a proof: 136 lines of gateway class → one declaration) ──
interface MattermostWebhookPayload {
  user_id?: string;
  user_name?: string;
  userId?: string;
  channel_id?: string;
  channel_name?: string;
  chatId?: string;
  text?: string;
  rawText?: string;
  post_id?: string;
  messageId?: string;
  team_id?: string;
}

const mattermost = defineWebhookChannel({
  id: 'mattermost',
  label: 'Mattermost',
  envRef: 'MATTERMOST_WEBHOOK_URL',
  isConfigured: () => Boolean(String(config.mattermostWebhookUrl || '').trim()),
  outboxDir: () => config.mattermostOutboxDir,
  statusFile: () => config.mattermostStatusFile,
  setupHint: 'Set MATTERMOST_WEBHOOK_URL to enable.',
  readyHint: 'Mattermost webhook configured. Ready to send messages.',
  mapInbound: (payload) => {
    const p = payload as MattermostWebhookPayload;
    const rawText = String(p.text || p.rawText || '').trim();
    if (!rawText) {
      return null;
    }
    return {
      userId: String(p.user_id || p.user_name || p.userId || '').trim() || 'mm-user',
      chatId: String(p.channel_id || p.channel_name || p.chatId || 'mattermost').trim(),
      rawText,
      messageId: String(p.post_id || p.messageId || '').trim() || null,
      isGroup: true,
      fields: {
        channelName: String(p.channel_name || ''),
        teamId: String(p.team_id || ''),
      },
    };
  },
});

export const MattermostGateway = mattermost.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(mattermost.plugin);

/** A simple-family plugin: webhook-class transport, send-capability honesty. */
type SimplePluginSpec = {
  id: string;
  label: string;
  GatewayClass: new (...args: never[]) => unknown;
  isConfigured: () => boolean;
  credentials?: Array<{ name: string; envRef: string; required: boolean }>;
};

const SIMPLE_PLUGINS: readonly SimplePluginSpec[] = [
  { id: 'matrix', label: 'Matrix', GatewayClass: MatrixGateway, isConfigured: () => Boolean(String(config.matrixBaseUrl || '').trim() && String(config.matrixAccessToken || '').trim()), credentials: [{ name: 'access token', envRef: 'MATRIX_ACCESS_TOKEN', required: true }] },
  { id: 'line', label: 'LINE', GatewayClass: LineGateway, isConfigured: () => Boolean(String(config.lineChannelAccessToken || '').trim()), credentials: [{ name: 'channel access token', envRef: 'LINE_CHANNEL_ACCESS_TOKEN', required: true }] },
  { id: 'google-chat', label: 'Google Chat', GatewayClass: GoogleChatGateway, isConfigured: () => Boolean(String(config.googleChatWebhookUrl || '').trim()), credentials: [{ name: 'webhook', envRef: 'GOOGLE_CHAT_WEBHOOK_URL', required: true }] },
  { id: 'feishu', label: 'Feishu / Lark', GatewayClass: FeishuGateway, isConfigured: () => Boolean(String(config.feishuWebhookUrl || '').trim()), credentials: [{ name: 'webhook', envRef: 'FEISHU_WEBHOOK_URL', required: true }] },
  { id: 'irc', label: 'IRC', GatewayClass: IrcGateway, isConfigured: () => Boolean(String(config.ircBridgeUrl || '').trim() || String(config.ircWebhookUrl || '').trim() || String(config.ircScriptPath || '').trim()), credentials: [] },
  { id: 'qq', label: 'QQ Bot', GatewayClass: QQGateway, isConfigured: () => Boolean(String(config.qqBotWebhookUrl || '').trim() || String(config.qqSendUrl || '').trim()), credentials: [] },
  { id: 'zalo', label: 'Zalo', GatewayClass: ZaloGateway, isConfigured: () => Boolean(String(config.zaloSendUrl || '').trim() && String(config.zaloAccessToken || '').trim()), credentials: [{ name: 'access token', envRef: 'ZALO_ACCESS_TOKEN', required: true }] },
  { id: 'wecom', label: 'WeCom', GatewayClass: WeComGateway, isConfigured: () => Boolean(String(config.wecomWebhookUrl || '').trim()), credentials: [{ name: 'webhook', envRef: 'WECOM_WEBHOOK_URL', required: true }] },
  { id: 'weixin', label: 'Weixin / WeChat', GatewayClass: WeixinGateway, isConfigured: () => Boolean(String(config.weixinBridgeUrl || '').trim() || String(config.weixinBridgeScript || '').trim()), credentials: [] },
  { id: 'yuanbao', label: 'Yuanbao', GatewayClass: YuanbaoGateway, isConfigured: () => Boolean(String(config.yuanbaoBridgeUrl || '').trim() || String(config.yuanbaoBridgeScript || '').trim()), credentials: [] },
  { id: 'sms', label: 'SMS', GatewayClass: SmsGateway, isConfigured: () => Boolean((String(config.smsSendUrl || '').trim() || String(config.smsApiBaseUrl || '').trim()) && String(config.smsProviderToken || '').trim()), credentials: [{ name: 'provider token', envRef: 'SMS_PROVIDER_TOKEN', required: true }] },
  { id: 'home-assistant', label: 'Home Assistant', GatewayClass: HomeAssistantGateway, isConfigured: () => Boolean(String(config.homeAssistantWebhookUrl || '').trim() || (String(config.homeAssistantUrl || '').trim() && String(config.homeAssistantToken || '').trim())), credentials: [{ name: 'long-lived token', envRef: 'HOME_ASSISTANT_TOKEN', required: false }] },
  { id: 'voice-call', label: 'Voice Call', GatewayClass: VoiceCallGateway, isConfigured: () => Boolean(String(config.voiceCallBridgeUrl || '').trim() || String(config.voiceCallBridgeScript || '').trim()), credentials: [] },
  { id: 'google-meet', label: 'Google Meet', GatewayClass: GoogleMeetGateway, isConfigured: () => Boolean(String(config.googleMeetBridgeUrl || '').trim() || String(config.googleMeetBridgeScript || '').trim()), credentials: [] },
  { id: 'twitch', label: 'Twitch', GatewayClass: TwitchGateway, isConfigured: () => Boolean(String(config.twitchBridgeUrl || '').trim() || String(config.twitchWebhookUrl || '').trim() || String(config.twitchScriptPath || '').trim()), credentials: [] },
  { id: 'nextcloud-talk', label: 'Nextcloud Talk', GatewayClass: NextcloudTalkGateway, isConfigured: () => Boolean(String(config.nextcloudTalkWebhookUrl || '').trim()), credentials: [{ name: 'webhook', envRef: 'NEXTCLOUD_TALK_WEBHOOK_URL', required: true }] },
  { id: 'synology-chat', label: 'Synology Chat', GatewayClass: SynologyChatGateway, isConfigured: () => Boolean(String(config.synologyChatWebhookUrl || '').trim()), credentials: [{ name: 'webhook', envRef: 'SYNOLOGY_CHAT_WEBHOOK_URL', required: true }] },
  { id: 'clickclack', label: 'ClickClack', GatewayClass: ClickClackGateway, isConfigured: () => Boolean(String(config.clickclackWebhookUrl || '').trim()), credentials: [{ name: 'webhook', envRef: 'CLICKCLACK_WEBHOOK_URL', required: true }] },
  { id: 'nostr', label: 'Nostr', GatewayClass: NostrGateway, isConfigured: () => Boolean(String(config.nostrBridgeUrl || '').trim()), credentials: [] },
];

for (const spec of SIMPLE_PLUGINS) {
  getChannelPluginRegistry().registerChannelPlugin(
    defineChannelPlugin({
      manifest: {
        id: spec.id,
        label: spec.label,
        manifestVersion: 1,
        capabilities: {
          sendMessage: true,
          editMessages: false,
          reactToMessages: false,
          interactiveApprovals: false,
          mediaAttachments: false,
          webhookIngress: true,
          sessionManagement: false,
        },
        credentials: spec.credentials ?? [],
      },
      module: {
        createGateway: (options) => new (spec.GatewayClass as new (...args: never[]) => unknown)(options as never),
        isConfigured: spec.isConfigured,
      },
    }),
  );
}
