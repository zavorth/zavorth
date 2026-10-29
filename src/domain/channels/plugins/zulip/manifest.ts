import type { ChannelPluginManifest } from '../../application/plugins/ChannelPluginManifest.js';

export const manifest: ChannelPluginManifest = {
  id: 'zulip',
  label: 'Zulip',
  manifestVersion: 1,
  summary: 'Zulip team chat with stream and topic threading support',
  readinessLevel: 'live',
  capabilities: {
    sendMessage: true,
    editMessages: true,
    reactToMessages: true,
    interactiveApprovals: true,
    mediaAttachments: true,
    webhookIngress: true,
    sessionManagement: true,
  },
  limits: {
    maxMessageLength: 10000,
  },
  credentials: [
    {
      name: 'botApiKey',
      envRef: 'ZULIP_API_KEY',
      required: true,
    },
    {
      name: 'siteUrl',
      envRef: 'ZULIP_SITE_URL',
      required: true,
    },
    {
      name: 'botEmail',
      envRef: 'ZULIP_BOT_EMAIL',
      required: true,
    },
  ],
  features: {
    attachments: true,
    threads: true,
    groupPolicy: true,
    approvals: true,
    rateLimit: true,
    localBridge: false,
    interactiveControls: true,
    slashCommands: true,
    richReplies: true,
    transport: 'webhook',
    outboundMarkdown: 'asterisk-bold-headings',
  },
  surface: {
    preset: 'chat-interactive',
    renderTarget: 'zulip-chat',
    affordances: {
      threading: true,
      reactions: true,
      inlineButtons: true,
      richCards: true,
    },
    limits: {
      maxMessageLength: 10000,
    },
  },
};

export default manifest;
