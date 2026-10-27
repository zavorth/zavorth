/**
 * Canonical self-registration for the simple gateway family (plugin form,
 * P8/S2: kit-based). One plugin package, twenty lightweight webhook channels
 * — each declared ONCE through the channel kit with ONLY its unique delta
 * (the inbound payload mapping); the kit absorbs the lifecycle boilerplate.
 * Deleting this folder removes all twenty channels from the next scan with
 * zero compile-time impact.
 */

import { config } from '../../../../../shared/config/index.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineWebhookChannel } from '../../../application/plugins/defineWebhookChannel.js';

// ── Matrix ──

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
  id: "mattermost",
  label: "Mattermost",
  envRef: "MATTERMOST_WEBHOOK_URL",
  isConfigured: () => Boolean(String(config.mattermostWebhookUrl || '').trim()),
  outboxDir: () => config.mattermostOutboxDir,
  statusFile: () => config.mattermostStatusFile,
  setupHint: 'Set MATTERMOST_WEBHOOK_URL to enable.',
  readyHint: 'Mattermost webhook configured. Ready to send messages.',
  mapInbound: (webhookPayload) => {
    const p = webhookPayload as MattermostWebhookPayload;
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

const matrix = defineWebhookChannel({
  id: "matrix",
  label: "Matrix",
  mode: "matrix",
  credentials: [{"name":"access token","envRef":"MATRIX_ACCESS_TOKEN","required":true}],
  isConfigured: () => Boolean(
      String(config.matrixBaseUrl || '').trim()
      && String(config.matrixAccessToken || '').trim(),
    ),
  outboxDir: () => config.matrixOutboxDir,
  statusFile: () => config.matrixStatusFile,
  mapInbound: (webhookPayload) => {

    const sender = String(
      (webhookPayload.sender as string)
      || (webhookPayload.user_id as string)
      || (webhookPayload.userId as string)
      || '',
    ).trim();
    const roomId = String(
      (webhookPayload.room_id as string)
      || (webhookPayload.roomId as string)
      || (webhookPayload.chatId as string)
      || config.matrixDefaultRoomId
      || '',
    ).trim();
    const content = webhookPayload.content && typeof webhookPayload.content === 'object'
      ? (webhookPayload.content as Record<string, unknown>)
      : null;
    const rawText = String(
      (content?.body as string)
      || (webhookPayload.body as string)
      || (webhookPayload.text as string)
      || (webhookPayload.rawText as string)
      || '',
    ).trim();
    const messageId = String(
      (webhookPayload.event_id as string)
      || (webhookPayload.eventId as string)
      || (webhookPayload.messageId as string)
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: sender || 'matrix-user',
      chatId: roomId || 'matrix',
      rawText,
      messageId,
      isGroup: true,
      fields: {
        roomId: roomId || null,
        messageType: String(content?.msgtype || 'm.text'),
      },
    };
  },
});

export const MatrixGateway = matrix.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(matrix.plugin);

// ── LINE Messaging API ──
const line = defineWebhookChannel({
  id: "line",
  label: "LINE Messaging API",
  mode: "line",
  credentials: [{"name":"channel access token","envRef":"LINE_CHANNEL_ACCESS_TOKEN","required":true}],
  isConfigured: () => Boolean(String(config.lineChannelAccessToken || '').trim()),
  outboxDir: () => config.lineOutboxDir,
  statusFile: () => config.lineStatusFile,
  mapInbound: (webhookPayload) => {

    const events = Array.isArray(webhookPayload.events) ? webhookPayload.events : [];
    if (events.length === 0) {
      return null;
    }

    const event = events[0] as Record<string, unknown>;
    const eventType = String(event.type || '').trim().toLowerCase();
    if (eventType !== 'message') {
      return null;
    }

    const message = event.message && typeof event.message === 'object'
      ? event.message as Record<string, unknown>
      : null;
    const messageType = String(message?.type || '').trim().toLowerCase();
    if (messageType !== 'text') {
      return null;
    }

    const source = event.source && typeof event.source === 'object'
      ? event.source as Record<string, unknown>
      : null;
    const userId = String(source?.userId || '').trim();
    const sourceType = String(source?.type || '').trim().toLowerCase();
    const chatId = String(
      source?.groupId
      || source?.roomId
      || source?.userId
      || config.lineDefaultTargetId
      || '',
    ).trim();
    const rawText = String(message?.text || '').trim();
    const messageId = String(event.messageId || '').trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'line-user',
      chatId: chatId || 'line',
      rawText,
      messageId,
      isGroup: sourceType === 'group' || sourceType === 'room',
      fields: {
        sourceType,
        replyToken: String(event.replyToken || '').trim() || null,
      },
    };
  },
});

export const LineGateway = line.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(line.plugin);

// ── Google Chat ──
interface GoogleChatWebhookPayload extends Record<string, unknown> {
  userId?: unknown;
  chatId?: unknown;
  text?: unknown;
  messageId?: unknown;
  message?: unknown;
}
const googleChat = defineWebhookChannel({
  id: "google-chat",
  label: "Google Chat",
  credentials: [{"name":"webhook","envRef":"GOOGLE_CHAT_WEBHOOK_URL","required":true}],
  isConfigured: () => Boolean(String(config.googleChatWebhookUrl || '').trim()),
  outboxDir: () => config.googleChatOutboxDir,
  statusFile: () => config.googleChatStatusFile,
  mapInbound: (webhookPayload) => {

    const message = webhookPayload.message && typeof webhookPayload.message === 'object'
      ? webhookPayload.message as Record<string, unknown>
      : null;
    if (!message) {
      return null;
    }

    const sender = message.sender && typeof message.sender === 'object'
      ? message.sender as Record<string, unknown>
      : null;
    const payload = webhookPayload as GoogleChatWebhookPayload;
    const userId = String(
      sender?.name
      || sender?.displayName
      || payload.userId
      || '',
    ).trim();
    const space = message.space && typeof message.space === 'object'
      ? message.space as Record<string, unknown>
      : null;
    const chatId = String(
      space?.name
      || space?.displayName
      || payload.chatId
      || 'google-chat',
    ).trim();
    const rawText = String(message.text || payload.text || '').trim();
    const messageId = String(message.name || payload.messageId || '').trim() || null;

    if (!rawText) {
      return null;
    }

    const thread = message.thread && typeof message.thread === 'object'
      ? message.thread as Record<string, unknown>
      : null;

    return {
      userId: userId || 'gchat-user',
      chatId: chatId || 'google-chat',
      rawText,
      messageId,
      isGroup: true,
      fields: {
        spaceType: String(space?.type || 'ROOM'),
        threadName: String(thread?.name || '').trim() || null,
      },
    };
  },
});

export const GoogleChatGateway = googleChat.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(googleChat.plugin);

// ── Feishu / Lark ──
interface FeishuWebhookPayload extends Record<string, unknown> {
  userId?: unknown;
  chatId?: unknown;
  text?: unknown;
  messageId?: unknown;
  event?: unknown;
  message?: unknown;
  sender?: unknown;
  chat?: unknown;
}
const feishu = defineWebhookChannel({
  id: "feishu",
  label: "Feishu / Lark",
  credentials: [{"name":"webhook","envRef":"FEISHU_WEBHOOK_URL","required":true}],
  isConfigured: () => Boolean(String(config.feishuWebhookUrl || '').trim()),
  outboxDir: () => config.feishuOutboxDir,
  statusFile: () => config.feishuStatusFile,
  mapInbound: (webhookPayload) => {

    const eventType = String(webhookPayload.type || webhookPayload.event_type || '').trim().toLowerCase();

    if (eventType === 'url_verification') {
      return null;
    }

    const event = webhookPayload.event && typeof webhookPayload.event === 'object'
      ? webhookPayload.event as Record<string, unknown>
      : webhookPayload;

    const sender = event.sender && typeof event.sender === 'object'
      ? event.sender as Record<string, unknown>
      : null;
    const payload = webhookPayload as FeishuWebhookPayload;
    const userId = String(
      sender?.sender_id
      || sender?.open_id
      || payload.userId
      || '',
    ).trim();

    const chat = event.chat && typeof event.chat === 'object'
      ? event.chat as Record<string, unknown>
      : null;
    const chatId = String(
      chat?.chat_id
      || payload.chatId
      || 'feishu',
    ).trim();

    const message = event.message && typeof event.message === 'object'
      ? event.message as Record<string, unknown>
      : null;
    const content = message?.content ? String(message.content) : '';
    let rawText = '';
    try {
      const parsed = JSON.parse(content);
      rawText = String(parsed.text || '').trim();
    } catch (error: unknown) {rawText = String(
        message?.content
        || payload.text
        || '',
      ).trim();
    }

    const messageId = String(
      message?.message_id
      || payload.messageId
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'feishu-user',
      chatId: chatId || 'feishu',
      rawText,
      messageId,
      isGroup: true,
      fields: {
        chatType: String(chat?.chat_type || 'group'),
        messageType: String(message?.message_type || 'text'),
      },
    };
  },
});

export const FeishuGateway = feishu.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(feishu.plugin);

// ── IRC ──
const irc = defineWebhookChannel({
  id: "irc",
  label: "IRC",
  mode: "local-bridge",
  credentials: [],
  isConfigured: () => Boolean(
      String(config.ircBridgeUrl || '').trim()
      || String(config.ircWebhookUrl || '').trim(),
    ),
  outboxDir: () => config.ircOutboxDir,
  statusFile: () => config.ircStatusFile,
  mapInbound: (webhookPayload) => {

    const userId = String(
      webhookPayload.nick
      || webhookPayload.user
      || webhookPayload.userId
      || webhookPayload.from
      || '',
    ).trim();
    const channel = String(
      webhookPayload.channel
      || webhookPayload.target
      || webhookPayload.chatId
      || '',
    ).trim();
    const rawText = String(
      webhookPayload.text
      || webhookPayload.message
      || webhookPayload.rawText
      || '',
    ).trim();
    const messageId = String(
      webhookPayload.messageId
      || webhookPayload.id
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'irc-user',
      chatId: channel || 'irc',
      rawText,
      messageId,
      isGroup: channel.startsWith('#'),
      fields: {
        ircChannel: channel || null,
        ircHost: String(webhookPayload.host || '').trim() || null,
      },
    };
  },
});

export const IrcGateway = irc.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(irc.plugin);

// ── QQ Bot ──
const qq = defineWebhookChannel({
  id: "qq",
  label: "QQ Bot",
  mode: "bot-http",
  credentials: [],
  isConfigured: () => Boolean(
      String(config.qqBotWebhookUrl || '').trim()
      || String(config.qqSendUrl || '').trim(),
    ),
  outboxDir: () => config.qqOutboxDir,
  statusFile: () => config.qqStatusFile,
  mapInbound: (webhookPayload) => {

    const author = webhookPayload.author && typeof webhookPayload.author === 'object'
      ? webhookPayload.author as { id?: string; user_openid?: string }
      : null;
    const userId = String(
      author?.id
      || author?.user_openid
      || webhookPayload.user_id
      || webhookPayload.userId
      || '',
    ).trim();
    const chatId = String(
      webhookPayload.group_openid
      || webhookPayload.channel_id
      || webhookPayload.guild_id
      || webhookPayload.chatId
      || 'qq',
    ).trim();
    const rawText = String(
      webhookPayload.content
      || webhookPayload.text
      || webhookPayload.rawText
      || '',
    ).trim();
    const messageId = String(
      webhookPayload.id
      || webhookPayload.messageId
      || '',
    ).trim() || null;
    const groupId = String(
      webhookPayload.group_openid
      || '',
    ).trim();

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'qq-user',
      chatId: chatId || 'qq',
      rawText,
      messageId,
      isGroup: Boolean(groupId),
      fields: {
        qqGroupId: groupId || null,
        qqChannelId: String(webhookPayload.channel_id || '').trim() || null,
        qqGuildId: String(webhookPayload.guild_id || '').trim() || null,
      },
    };
  },
});

export const QQGateway = qq.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(qq.plugin);

// ── Zalo ──
interface ZaloWebhookPayload extends Record<string, unknown> {
  userId?: unknown;
  chatId?: unknown;
  text?: unknown;
  rawText?: unknown;
  messageId?: unknown;
  msg_id?: unknown;
  sender?: unknown;
  message?: unknown;
}
const zalo = defineWebhookChannel({
  id: "zalo",
  label: "Zalo",
  mode: "bot-http",
  credentials: [{"name":"access token","envRef":"ZALO_ACCESS_TOKEN","required":true}],
  isConfigured: () => Boolean(
      String(config.zaloSendUrl || '').trim()
      && String(config.zaloAccessToken || '').trim(),
    ),
  outboxDir: () => config.zaloOutboxDir,
  statusFile: () => config.zaloStatusFile,
  mapInbound: (webhookPayload) => {

    const payload = webhookPayload as ZaloWebhookPayload;
    const sender = payload.sender && typeof payload.sender === 'object'
      ? payload.sender as Record<string, unknown>
      : null;
    const userId = String(
      sender?.id
      || payload.userId
      || '',
    ).trim();
    const chatId = String(
      sender?.id
      || payload.chatId
      || 'zalo',
    ).trim();
    const message = payload.message && typeof payload.message === 'object'
      ? payload.message as Record<string, unknown>
      : null;
    const rawText = String(
      message?.text
      || payload.text
      || payload.rawText
      || '',
    ).trim();
    const messageId = String(
      payload.messageId
      || payload.msg_id
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'zalo-user',
      chatId: chatId || 'zalo',
      rawText,
      messageId,
      isGroup: false,
      fields: {},
    };
  },
});

export const ZaloGateway = zalo.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(zalo.plugin);

// ── WeCom ──
const wecom = defineWebhookChannel({
  id: "wecom",
  label: "WeCom",
  credentials: [{"name":"webhook","envRef":"WECOM_WEBHOOK_URL","required":true}],
  isConfigured: () => Boolean(String(config.wecomWebhookUrl || '').trim()),
  outboxDir: () => config.wecomOutboxDir,
  statusFile: () => config.wecomStatusFile,
  mapInbound: (webhookPayload) => {

    const userId = String(
      webhookPayload['FromUserName']
      || webhookPayload['userId']
      || '',
    ).trim();
    const chatId = String(
      webhookPayload['ChatId']
      || webhookPayload['chatId']
      || 'wecom',
    ).trim();
    const rawText = String(
      webhookPayload['Content']
      || webhookPayload['text']
      || webhookPayload['rawText']
      || '',
    ).trim();
    const messageId = String(
      webhookPayload['MsgId']
      || webhookPayload['messageId']
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'wecom-user',
      chatId: chatId || 'wecom',
      rawText,
      messageId,
      isGroup: true,
      fields: {},
    };
  },
});

export const WeComGateway = wecom.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(wecom.plugin);

// ── Weixin / WeChat ──
interface WeixinWebhookPayload {
  FromUserName?: string;
  userId?: string;
  sender?: string;
  ToUserName?: string;
  chatId?: string;
  Content?: string;
  content?: string;
  text?: string;
  rawText?: string;
  MsgId?: string;
  messageId?: string;
  MsgType?: string;
}
const weixin = defineWebhookChannel({
  id: "weixin",
  label: "Weixin / WeChat",
  mode: "local-bridge",
  credentials: [],
  isConfigured: () => Boolean(
      String(config.weixinBridgeUrl || '').trim()
      || String(config.weixinBridgeScript || '').trim(),
    ),
  outboxDir: () => config.weixinOutboxDir,
  statusFile: () => config.weixinStatusFile,
  mapInbound: (webhookPayload) => {

    const p = webhookPayload as WeixinWebhookPayload;
    const userId = String(p.FromUserName || p.userId || p.sender || '').trim();
    const chatId = String(p.ToUserName || p.chatId || 'weixin').trim();
    const rawText = String(p.Content || p.content || p.text || p.rawText || '').trim();
    const messageId = String(p.MsgId || p.messageId || '').trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'weixin-user',
      chatId: chatId || 'weixin',
      rawText,
      messageId,
      isGroup: false,
      fields: {
        msgType: String(p.MsgType || 'text'),
      },
    };
  },
});

export const WeixinGateway = weixin.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(weixin.plugin);

// ── Yuanbao ──
const yuanbao = defineWebhookChannel({
  id: "yuanbao",
  label: "Yuanbao",
  mode: "local-bridge",
  credentials: [],
  isConfigured: () => Boolean(
      String(config.yuanbaoBridgeUrl || '').trim()
      || String(config.yuanbaoBridgeScript || '').trim(),
    ),
  outboxDir: () => config.yuanbaoOutboxDir,
  statusFile: () => config.yuanbaoStatusFile,
  mapInbound: (webhookPayload) => {

    const userId = String(
      webhookPayload['userId']
      || webhookPayload['sender']
      || '',
    ).trim();
    const chatId = String(
      webhookPayload['chatId']
      || webhookPayload['conversationId']
      || 'yuanbao',
    ).trim();
    const rawText = String(
      webhookPayload['text']
      || webhookPayload['content']
      || webhookPayload['rawText']
      || '',
    ).trim();
    const messageId = String(
      webhookPayload['messageId']
      || webhookPayload['msgId']
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'yuanbao-user',
      chatId: chatId || 'yuanbao',
      rawText,
      messageId,
      isGroup: false,
      fields: {},
    };
  },
});

export const YuanbaoGateway = yuanbao.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(yuanbao.plugin);

// ── SMS ──
const sms = defineWebhookChannel({
  id: "sms",
  label: "SMS",
  mode: "bot-http",
  credentials: [{"name":"provider token","envRef":"SMS_PROVIDER_TOKEN","required":true}],
  isConfigured: () => Boolean(
      (String(config.smsSendUrl || '').trim() || String(config.smsApiBaseUrl || '').trim())
      && String(config.smsProviderToken || '').trim(),
    ),
  outboxDir: () => config.smsOutboxDir,
  statusFile: () => config.smsStatusFile,
  mapInbound: (webhookPayload) => {

    const userId = String(
      webhookPayload.from
      || webhookPayload.sender
      || webhookPayload.phone
      || webhookPayload.userId
      || '',
    ).trim();
    const chatId = String(
      webhookPayload.to
      || webhookPayload.chatId
      || 'sms',
    ).trim();
    const rawText = String(
      webhookPayload.body
      || webhookPayload.text
      || webhookPayload.content
      || webhookPayload.rawText
      || '',
    ).trim();
    const messageId = String(
      webhookPayload.messageId
      || webhookPayload.sid
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'sms-user',
      chatId: chatId || 'sms',
      rawText,
      messageId,
      isGroup: false,
      fields: {
        provider: String(webhookPayload.provider || ''),
      },
    };
  },
});

export const SmsGateway = sms.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(sms.plugin);

// ── Home Assistant ──
const homeAssistant = defineWebhookChannel({
  id: "home-assistant",
  label: "Home Assistant",
  credentials: [{"name":"long-lived token","envRef":"HOME_ASSISTANT_TOKEN","required":false}],
  isConfigured: () => Boolean(
      String(config.homeAssistantWebhookUrl || '').trim()
      || (String(config.homeAssistantUrl || '').trim() && String(config.homeAssistantToken || '').trim()),
    ),
  outboxDir: () => config.homeAssistantOutboxDir,
  statusFile: () => config.homeAssistantStatusFile,
  mapInbound: (webhookPayload) => {

    const userId = String(
      webhookPayload['user_id']
      || webhookPayload['userId']
      || webhookPayload['entity_id']
      || '',
    ).trim();
    const chatId = String(
      webhookPayload['chatId']
      || webhookPayload['source']
      || 'home-assistant',
    ).trim();
    const rawText = String(
      webhookPayload['message']
      || webhookPayload['text']
      || webhookPayload['rawText']
      || '',
    ).trim();
    const messageId = String(
      webhookPayload['messageId']
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'ha-user',
      chatId: chatId || 'home-assistant',
      rawText,
      messageId,
      isGroup: false,
      fields: {
        eventType: String(webhookPayload['event_type'] || ''),
      },
    };
  },
});

export const HomeAssistantGateway = homeAssistant.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(homeAssistant.plugin);

// ── Voice Call ──
interface VoiceCallWebhookPayload {
  caller?: string;
  from?: string;
  userId?: string;
  chatId?: string;
  callId?: string;
  transcript?: string;
  text?: string;
  rawText?: string;
  messageId?: string;
  status?: string;
  duration?: string | number | null;
}
const voiceCall = defineWebhookChannel({
  id: "voice-call",
  label: "Voice Call",
  mode: "local-bridge",
  credentials: [],
  isConfigured: () => Boolean(
      String(config.voiceCallBridgeUrl || '').trim()
      || String(config.voiceCallBridgeScript || '').trim(),
    ),
  outboxDir: () => config.voiceCallOutboxDir,
  statusFile: () => config.voiceCallStatusFile,
  mapInbound: (webhookPayload) => {

    const p = webhookPayload as VoiceCallWebhookPayload;
    const userId = String(p.caller || p.from || p.userId || '').trim();
    const chatId = String(p.chatId || p.callId || 'voice-call').trim();
    const rawText = String(p.transcript || p.text || p.rawText || '').trim();
    const messageId = String(p.callId || p.messageId || '').trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'voice-user',
      chatId: chatId || 'voice-call',
      rawText,
      messageId,
      isGroup: false,
      fields: {
        callStatus: String(p.status || ''),
        duration: p.duration || null,
      },
    };
  },
});

export const VoiceCallGateway = voiceCall.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(voiceCall.plugin);

// ── Google Meet ──
const googleMeet = defineWebhookChannel({
  id: "google-meet",
  label: "Google Meet",
  mode: "local-bridge",
  credentials: [],
  isConfigured: () => Boolean(
      String(config.googleMeetBridgeUrl || '').trim()
      || String(config.googleMeetBridgeScript || '').trim(),
    ),
  outboxDir: () => config.googleMeetOutboxDir,
  statusFile: () => config.googleMeetStatusFile,
  mapInbound: (webhookPayload) => {

    const userId = String(
      webhookPayload['participant']
      || webhookPayload['userId']
      || '',
    ).trim();
    const chatId = String(
      webhookPayload['meetingId']
      || webhookPayload['space']
      || webhookPayload['chatId']
      || 'google-meet',
    ).trim();
    const rawText = String(
      webhookPayload['text']
      || webhookPayload['transcript']
      || webhookPayload['rawText']
      || '',
    ).trim();
    const messageId = String(
      webhookPayload['messageId']
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'meet-user',
      chatId: chatId || 'google-meet',
      rawText,
      messageId,
      isGroup: true,
      fields: {
        meetingId: chatId,
      },
    };
  },
});

export const GoogleMeetGateway = googleMeet.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(googleMeet.plugin);

// ── Twitch ──
interface TwitchWebhookPayload {
  user?: string;
  chatter?: string;
  userId?: string;
  channel?: string;
  room?: string;
  chatId?: string;
  message?: string;
  text?: string;
  rawText?: string;
  messageId?: string;
  id?: string;
  badges?: string;
}
const twitch = defineWebhookChannel({
  id: "twitch",
  label: "Twitch",
  mode: "local-bridge",
  credentials: [],
  isConfigured: () => Boolean(
      String(config.twitchBridgeUrl || '').trim()
      || String(config.twitchWebhookUrl || '').trim(),
    ),
  outboxDir: () => config.twitchOutboxDir,
  statusFile: () => config.twitchStatusFile,
  mapInbound: (webhookPayload) => {

    const p = webhookPayload as TwitchWebhookPayload;
    const userId = String(p.user || p.chatter || p.userId || '').trim();
    const chatId = String(p.channel || p.room || p.chatId || 'twitch').trim();
    const rawText = String(p.message || p.text || p.rawText || '').trim();
    const messageId = String(p.messageId || p.id || '').trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'twitch-user',
      chatId: chatId || 'twitch',
      rawText,
      messageId,
      isGroup: true,
      fields: {
        channel: chatId,
        badges: String(p.badges || ''),
      },
    };
  },
});

export const TwitchGateway = twitch.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(twitch.plugin);

// ── Nextcloud Talk ──
interface NextcloudTalkWebhookPayload {
  user_id?: string;
  actorId?: string;
  userId?: string;
  token?: string;
  roomToken?: string;
  chatId?: string;
  message?: string;
  text?: string;
  rawText?: string;
  messageId?: string;
  id?: string;
  roomName?: string;
  messageType?: string;
}
const nextcloudTalk = defineWebhookChannel({
  id: "nextcloud-talk",
  label: "Nextcloud Talk",
  credentials: [{"name":"webhook","envRef":"NEXTCLOUD_TALK_WEBHOOK_URL","required":true}],
  isConfigured: () => Boolean(String(config.nextcloudTalkWebhookUrl || '').trim()),
  outboxDir: () => config.nextcloudTalkOutboxDir,
  statusFile: () => config.nextcloudTalkStatusFile,
  mapInbound: (webhookPayload) => {

    const payload = webhookPayload as NextcloudTalkWebhookPayload;
    const userId = String(
      payload.user_id
      || payload.actorId
      || payload.userId
      || '',
    ).trim();
    const chatId = String(
      payload.token
      || payload.roomToken
      || payload.chatId
      || 'nextcloud-talk',
    ).trim();
    const rawText = String(
      payload.message
      || payload.text
      || payload.rawText
      || '',
    ).trim();
    const messageId = String(
      payload.messageId
      || payload.id
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'nc-user',
      chatId: chatId || 'nextcloud-talk',
      rawText,
      messageId,
      isGroup: true,
      fields: {
        roomName: String(payload.roomName || ''),
        messageType: String(payload.messageType || 'comment'),
      },
    };
  },
});

export const NextcloudTalkGateway = nextcloudTalk.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(nextcloudTalk.plugin);

// ── Synology Chat ──
const synologyChat = defineWebhookChannel({
  id: "synology-chat",
  label: "Synology Chat",
  credentials: [{"name":"webhook","envRef":"SYNOLOGY_CHAT_WEBHOOK_URL","required":true}],
  isConfigured: () => Boolean(String(config.synologyChatWebhookUrl || '').trim()),
  outboxDir: () => config.synologyChatOutboxDir,
  statusFile: () => config.synologyChatStatusFile,
  mapInbound: (webhookPayload) => {

    const userId = String(
      webhookPayload['user_id']
      || webhookPayload['username']
      || webhookPayload['userId']
      || '',
    ).trim();
    const chatId = String(
      webhookPayload['channel']
      || webhookPayload['chatId']
      || 'synology-chat',
    ).trim();
    const rawText = String(
      webhookPayload['text']
      || webhookPayload['rawText']
      || '',
    ).trim();
    const messageId = String(
      webhookPayload['messageId']
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'syno-user',
      chatId: chatId || 'synology-chat',
      rawText,
      messageId,
      isGroup: true,
      fields: {},
    };
  },
});

export const SynologyChatGateway = synologyChat.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(synologyChat.plugin);

// ── ClickClack ──
const clickclack = defineWebhookChannel({
  id: "clickclack",
  label: "ClickClack",
  credentials: [{"name":"webhook","envRef":"CLICKCLACK_WEBHOOK_URL","required":true}],
  isConfigured: () => Boolean(String(config.clickclackWebhookUrl || '').trim()),
  outboxDir: () => config.clickclackOutboxDir,
  statusFile: () => config.clickclackStatusFile,
  mapInbound: (webhookPayload) => {

    const userId = String(
      webhookPayload['user_id']
      || webhookPayload['sender']
      || webhookPayload['userId']
      || '',
    ).trim();
    const chatId = String(
      webhookPayload['channel']
      || webhookPayload['chatId']
      || 'clickclack',
    ).trim();
    const rawText = String(
      webhookPayload['text']
      || webhookPayload['message']
      || webhookPayload['rawText']
      || '',
    ).trim();
    const messageId = String(
      webhookPayload['messageId']
      || webhookPayload['id']
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'cc-user',
      chatId: chatId || 'clickclack',
      rawText,
      messageId,
      isGroup: false,
      fields: {},
    };
  },
});

export const ClickClackGateway = clickclack.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(clickclack.plugin);

// ── Nostr ──
interface NostrWebhookPayload {
  pubkey?: string;
  author?: string;
  userId?: string;
  chatId?: string;
  relay?: string;
  content?: string;
  text?: string;
  rawText?: string;
  id?: string;
  eventId?: string;
  messageId?: string;
  kind?: number;
}
const nostr = defineWebhookChannel({
  id: "nostr",
  label: "Nostr",
  mode: "local-bridge",
  credentials: [],
  isConfigured: () => Boolean(
      String(config.nostrBridgeUrl || '').trim(),
    ),
  outboxDir: () => config.nostrOutboxDir,
  statusFile: () => config.nostrStatusFile,
  mapInbound: (webhookPayload) => {

    const payload = webhookPayload as NostrWebhookPayload;

    const userId = String(
      payload.pubkey
      || payload.author
      || payload.userId
      || '',
    ).trim();
    const chatId = String(
      payload.chatId
      || payload.relay
      || 'nostr',
    ).trim();
    const rawText = String(
      payload.content
      || payload.text
      || payload.rawText
      || '',
    ).trim();
    const messageId = String(
      payload.id
      || payload.eventId
      || payload.messageId
      || '',
    ).trim() || null;

    if (!rawText) {
      return null;
    }

    return {
      userId: userId || 'nostr-user',
      chatId: chatId || 'nostr',
      rawText,
      messageId,
      isGroup: false,
      fields: {
        kind: payload.kind ?? 1,
        relay: String(payload.relay || ''),
      },
    };
  },
});

export const NostrGateway = nostr.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(nostr.plugin);

// ── ntfy ──────────────────────────────────────────────────────────────────────
// The push-notification channel: an agent that can reach the operator's
// phone for a penny. Publishing is one POST to the topic URL; inbound is
// the ntfy JSON message shape (webhook/subscription delivered). Declared
// with env-based closures so the shared config factory stays untouched —
// the channel owns its own configuration surface.

interface NtfyWebhookPayload {
  id?: string;
  time?: number;
  event?: string;
  topic?: string;
  title?: string;
  message?: string;
  tags?: string[];
  priority?: number;
  userId?: string;
}

const ntfy = defineWebhookChannel({
  id: "ntfy",
  label: "ntfy",
  envRef: "NTFY_TOPIC_URL",
  isConfigured: () => Boolean(String(process.env.NTFY_TOPIC_URL ?? '').trim()),
  outboxDir: () => String(process.env.NTFY_OUTBOX_DIR ?? 'data/outbox/ntfy'),
  statusFile: () => String(process.env.NTFY_STATUS_FILE ?? 'data/status/ntfy.json'),
  setupHint: 'Set NTFY_TOPIC_URL (e.g. https://ntfy.sh/my-zavorth-topic) to enable push delivery.',
  readyHint: 'ntfy topic configured. The operator reachable on the phone.',
  mapInbound: (webhookPayload) => {
    const payload = webhookPayload as NtfyWebhookPayload;
    // ntfy emits subscription lifecycle events too; only real messages are
    // agent business.
    if (payload.event && payload.event !== 'message') {
      return null;
    }
    const rawText = String(
      payload.message
      || payload.title
      || '',
    ).trim();
    if (!rawText) {
      return null;
    }
    return {
      userId: String(payload.userId || payload.topic || 'ntfy-user').trim(),
      chatId: String(payload.topic || 'ntfy').trim(),
      rawText,
      messageId: String(payload.id || '').trim() || null,
      isGroup: false,
      fields: {
        title: String(payload.title || ''),
        tags: Array.isArray(payload.tags) ? payload.tags.map(String) : [],
        priority: typeof payload.priority === 'number' ? payload.priority : null,
      },
    };
  },
});

export const NtfyGateway = ntfy.gatewayClass;
getChannelPluginRegistry().registerChannelPlugin(ntfy.plugin);
