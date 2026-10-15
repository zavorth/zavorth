/**
 * Canonical self-registration for the simple gateway family (plugin-first).
 * One folder, twenty lightweight webhook transports: deleting this folder
 * removes all twenty channels from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../../config/index.js';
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
import { MattermostGateway } from './MattermostGateway.js';
import { SynologyChatGateway } from './SynologyChatGateway.js';
import { ClickClackGateway } from './ClickClackGateway.js';
import { NostrGateway } from './NostrGateway.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'matrix',
  createGateway: (options) => new MatrixGateway(options as never),
  isConfigured: () => Boolean(String(config.matrixBaseUrl || '').trim() && String(config.matrixAccessToken || '').trim()),
});

registerChannelGatewayModule({
  id: 'line',
  createGateway: (options) => new LineGateway(options as never),
  isConfigured: () => Boolean(String(config.lineChannelAccessToken || '').trim()),
});

registerChannelGatewayModule({
  id: 'google-chat',
  createGateway: (options) => new GoogleChatGateway(options as never),
  isConfigured: () => Boolean(String(config.googleChatWebhookUrl || '').trim()),
});

registerChannelGatewayModule({
  id: 'feishu',
  createGateway: (options) => new FeishuGateway(options as never),
  isConfigured: () => Boolean(String(config.feishuWebhookUrl || '').trim()),
});

registerChannelGatewayModule({
  id: 'irc',
  createGateway: (options) => new IrcGateway(options as never),
  isConfigured: () => Boolean(String(config.ircBridgeUrl || '').trim() || String(config.ircWebhookUrl || '').trim() || String(config.ircScriptPath || '').trim()),
});

registerChannelGatewayModule({
  id: 'qq',
  createGateway: (options) => new QQGateway(options as never),
  isConfigured: () => Boolean(String(config.qqBotWebhookUrl || '').trim() || String(config.qqSendUrl || '').trim()),
});

registerChannelGatewayModule({
  id: 'zalo',
  createGateway: (options) => new ZaloGateway(options as never),
  isConfigured: () => Boolean(String(config.zaloSendUrl || '').trim() && String(config.zaloAccessToken || '').trim()),
});

registerChannelGatewayModule({
  id: 'wecom',
  createGateway: (options) => new WeComGateway(options as never),
  isConfigured: () => Boolean(String(config.wecomWebhookUrl || '').trim()),
});

registerChannelGatewayModule({
  id: 'weixin',
  createGateway: (options) => new WeixinGateway(options as never),
  isConfigured: () => Boolean(String(config.weixinBridgeUrl || '').trim() || String(config.weixinBridgeScript || '').trim()),
});

registerChannelGatewayModule({
  id: 'yuanbao',
  createGateway: (options) => new YuanbaoGateway(options as never),
  isConfigured: () => Boolean(String(config.yuanbaoBridgeUrl || '').trim() || String(config.yuanbaoBridgeScript || '').trim()),
});

registerChannelGatewayModule({
  id: 'sms',
  createGateway: (options) => new SmsGateway(options as never),
  isConfigured: () => Boolean((String(config.smsSendUrl || '').trim() || String(config.smsApiBaseUrl || '').trim()) && String(config.smsProviderToken || '').trim()),
});

registerChannelGatewayModule({
  id: 'home-assistant',
  createGateway: (options) => new HomeAssistantGateway(options as never),
  isConfigured: () => Boolean(String(config.homeAssistantWebhookUrl || '').trim() || (String(config.homeAssistantUrl || '').trim() && String(config.homeAssistantToken || '').trim())),
});

registerChannelGatewayModule({
  id: 'voice-call',
  createGateway: (options) => new VoiceCallGateway(options as never),
  isConfigured: () => Boolean(String(config.voiceCallBridgeUrl || '').trim() || String(config.voiceCallBridgeScript || '').trim()),
});

registerChannelGatewayModule({
  id: 'google-meet',
  createGateway: (options) => new GoogleMeetGateway(options as never),
  isConfigured: () => Boolean(String(config.googleMeetBridgeUrl || '').trim() || String(config.googleMeetBridgeScript || '').trim()),
});

registerChannelGatewayModule({
  id: 'twitch',
  createGateway: (options) => new TwitchGateway(options as never),
  isConfigured: () => Boolean(String(config.twitchBridgeUrl || '').trim() || String(config.twitchWebhookUrl || '').trim() || String(config.twitchScriptPath || '').trim()),
});

registerChannelGatewayModule({
  id: 'nextcloud-talk',
  createGateway: (options) => new NextcloudTalkGateway(options as never),
  isConfigured: () => Boolean(String(config.nextcloudTalkWebhookUrl || '').trim()),
});

registerChannelGatewayModule({
  id: 'mattermost',
  createGateway: (options) => new MattermostGateway(options as never),
  isConfigured: () => Boolean(String(config.mattermostWebhookUrl || '').trim()),
});

registerChannelGatewayModule({
  id: 'synology-chat',
  createGateway: (options) => new SynologyChatGateway(options as never),
  isConfigured: () => Boolean(String(config.synologyChatWebhookUrl || '').trim()),
});

registerChannelGatewayModule({
  id: 'clickclack',
  createGateway: (options) => new ClickClackGateway(options as never),
  isConfigured: () => Boolean(String(config.clickclackWebhookUrl || '').trim()),
});

registerChannelGatewayModule({
  id: 'nostr',
  createGateway: (options) => new NostrGateway(options as never),
  isConfigured: () => Boolean(String(config.nostrBridgeUrl || '').trim()),
});

