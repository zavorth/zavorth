import { PLATFORM_KEYS, type PlatformKey } from '../../../contracts/core/PlatformContract.js';

/**
 * Single, data-driven source of truth for per-channel capability features.
 * Any channel ID not listed gets the deterministic defaults below, so a new
 * channel added to PLATFORM_KEYS and CHANNEL_MANIFEST is fully functional
 * without editing feature arrays scattered across services.
 */
/**
 * Outbound markdown style declared by a channel: how the channel send
 * pipeline rewrites generic markdown (**bold**, *italic*, [label](url),
 * # headings) into the flavor the channel actually renders.
 */
export type ChannelOutboundMarkdown =
  | 'asterisk-bold-angle-links'
  | 'asterisk-bold-headings'
  | 'html-inline-tags'
  | 'plain-no-markdown';

export interface ChannelFeatureProfile {
  attachments: boolean;
  threads: boolean;
  groupPolicy: boolean;
  approvals: boolean;
  rateLimit: boolean;
  localBridge: boolean;
  interactiveControls: boolean;
  slashCommands: boolean;
  richReplies: boolean;
  /** How this channel delivers events into the runtime — data for transport decisions. */
  transport: 'native' | 'webhook' | 'bridge' | 'polling' | 'local';
  /** Declared outbound markdown rewrite style; omitted channels pass copy through. */
  outboundMarkdown?: ChannelOutboundMarkdown;
}

const ALL_FALSE: ChannelFeatureProfile = {
  attachments: false,
  threads: false,
  groupPolicy: false,
  approvals: false,
  rateLimit: false,
  localBridge: false,
  interactiveControls: false,
  slashCommands: false,
  richReplies: false,
  transport: 'polling',
};

const RICH_CHAT_FEATURES: ChannelFeatureProfile = {
  attachments: true,
  threads: true,
  groupPolicy: true,
  approvals: false,
  rateLimit: true,
  localBridge: false,
  interactiveControls: true,
  slashCommands: true,
  richReplies: true,
  transport: 'native',
};

const MESSAGING_FEATURES: ChannelFeatureProfile = {
  attachments: true,
  threads: false,
  groupPolicy: true,
  approvals: true,
  rateLimit: true,
  localBridge: true,
  interactiveControls: true,
  slashCommands: false,
  richReplies: true,
  transport: 'polling',
};

const CHANNEL_FEATURE_PROFILES: Readonly<Record<string, ChannelFeatureProfile>> = {
  telegram: { ...RICH_CHAT_FEATURES, transport: 'native', outboundMarkdown: 'asterisk-bold-headings' },
  discord: { ...RICH_CHAT_FEATURES, transport: 'native', outboundMarkdown: 'asterisk-bold-angle-links' },
  slack: { ...RICH_CHAT_FEATURES, transport: 'webhook', outboundMarkdown: 'asterisk-bold-angle-links' },
  teams: { ...RICH_CHAT_FEATURES, transport: 'webhook', outboundMarkdown: 'html-inline-tags' },
  whatsapp: { ...MESSAGING_FEATURES, localBridge: false, rateLimit: true, transport: 'webhook', outboundMarkdown: 'asterisk-bold-headings' },
  instagram: { ...MESSAGING_FEATURES, localBridge: false, approvals: false, slashCommands: false, transport: 'webhook' },
  signal: { ...MESSAGING_FEATURES, localBridge: true, transport: 'bridge' },
  imessage: { ...MESSAGING_FEATURES, localBridge: true, transport: 'bridge' },
  email: { attachments: true, threads: true, groupPolicy: true, approvals: true, rateLimit: true, localBridge: false, interactiveControls: false, slashCommands: false, richReplies: true, transport: 'bridge', outboundMarkdown: 'html-inline-tags' },
  matrix: { ...RICH_CHAT_FEATURES, transport: 'webhook', outboundMarkdown: 'plain-no-markdown' },
  line: { ...MESSAGING_FEATURES, transport: 'bridge' },
  'google-chat': { ...RICH_CHAT_FEATURES, threads: false, transport: 'webhook' },
  feishu: { ...RICH_CHAT_FEATURES, transport: 'bridge' },
  irc: { ...ALL_FALSE, groupPolicy: true, slashCommands: false, localBridge: true, transport: 'bridge', outboundMarkdown: 'plain-no-markdown' },
  qq: { ...MESSAGING_FEATURES, transport: 'bridge' },
  zalo: { ...MESSAGING_FEATURES, transport: 'bridge' },
  wecom: { ...RICH_CHAT_FEATURES, transport: 'bridge' },
  weixin: { ...MESSAGING_FEATURES, transport: 'bridge' },
  yuanbao: { ...MESSAGING_FEATURES, transport: 'bridge' },
  sms: { ...ALL_FALSE, attachments: false, groupPolicy: false, transport: 'bridge' },
  'home-assistant': { ...ALL_FALSE, transport: 'webhook' },
  'voice-call': { ...ALL_FALSE, localBridge: true, transport: 'bridge' },
  'google-meet': { ...ALL_FALSE, transport: 'webhook' },
  twitch: { ...ALL_FALSE, groupPolicy: true, transport: 'bridge' },
  'nextcloud-talk': { ...RICH_CHAT_FEATURES, transport: 'webhook' },
  mattermost: { ...RICH_CHAT_FEATURES, transport: 'webhook' },
  'synology-chat': { ...RICH_CHAT_FEATURES, transport: 'webhook' },
  clickclack: { ...MESSAGING_FEATURES, transport: 'bridge' },
  nostr: { ...ALL_FALSE, groupPolicy: true, localBridge: true, transport: 'bridge' },
};

const DEFAULT_PROFILE: ChannelFeatureProfile = { ...ALL_FALSE };

export function getChannelFeatureProfile(channelId: string): ChannelFeatureProfile {
  const normalized = String(channelId || '').trim().toLowerCase();
  return CHANNEL_FEATURE_PROFILES[normalized] ?? DEFAULT_PROFILE;
}

export function listChannelFeatureProfiles(): Readonly<Record<string, ChannelFeatureProfile>> {
  return CHANNEL_FEATURE_PROFILES;
}

export function getSupportedFeatureChannels(): PlatformKey[] {
  return PLATFORM_KEYS.filter((key) => CHANNEL_FEATURE_PROFILES[key] !== undefined);
}
