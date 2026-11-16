import { atom } from 'nanostores';
import type { MarketplaceItem } from '@zavorth/ui';
import { CHANNEL_IDS, PLATFORM_KEYS, type ChannelIdValue } from '../../../../../src/domain/channels/catalog/ChannelIdentifiers';

export interface ChannelCredentials {
  readonly token?: string | undefined;
  readonly webhookUrl?: string | undefined;
  readonly clientId?: string | undefined;
  readonly clientSecret?: string | undefined;
  readonly phoneNumber?: string | undefined;
  readonly guildId?: string | undefined;
}

export interface ChannelConfigRecord {
  readonly id: ChannelIdValue;
  readonly enabled: boolean;
  readonly credentials: ChannelCredentials;
  readonly lastActiveAt?: number | undefined;
  readonly error?: string | undefined;
}

const LOCAL_STORAGE_CHANNELS_KEY = 'zavorth:desktop:channels-config:v2';

/**
 * Human-friendly metadata mapping for canonical channels.
 */
const CHANNEL_METADATA: Record<
  ChannelIdValue,
  {
    name: string;
    description: string;
    capabilities: readonly string[];
  }
> = {
  telegram: {
    name: 'Telegram Bot Gateway',
    description: 'Sovereign Telegram bot integration supporting MarkdownV2, media uploads, and inline commands.',
    capabilities: ['Direct Messages', 'Group Chats', 'Media Streaming', 'Inline Queries'],
  },
  discord: {
    name: 'Discord Bot Mesh',
    description: 'High-throughput Discord bot connecting multi-agent swarms to community server channels.',
    capabilities: ['Guild Channels', 'Threads', 'Slash Commands', 'Voice Room Events'],
  },
  whatsapp: {
    name: 'WhatsApp Business Cloud',
    description: 'Direct conversational WhatsApp bridge with end-to-end webhook validation and templates.',
    capabilities: ['E.164 Phone Pairing', 'Media Attachments', 'Location Payloads', 'Interactive Buttons'],
  },
  slack: {
    name: 'Slack Bolt Enterprise',
    description: 'Enterprise Slack app bridge supporting Socket Mode, Block Kit interactive surfaces, and threads.',
    capabilities: ['Workspaces', 'Block Kit', 'Thread Continuity', 'Enterprise Grid'],
  },
  signal: {
    name: 'Signal Protocol Mesh',
    description: 'Privacy-first end-to-end encrypted messaging via local Signal CLI REST daemon.',
    capabilities: ['End-to-End Encryption', 'Zero Metadata', 'Self-Destruct Messages'],
  },
  teams: {
    name: 'Microsoft Teams Bot',
    description: 'Azure Bot Framework connector supporting adaptive cards, tenant isolation, and team channels.',
    capabilities: ['Adaptive Cards', 'Tenant Scopes', 'Single Sign-On', 'Channel Mentions'],
  },
  instagram: {
    name: 'Instagram Direct API',
    description: 'Meta Graph API connector for automated creator and business Instagram Direct inbox interactions.',
    capabilities: ['Direct Messaging', 'Story Mentions', 'Quick Replies'],
  },
  imessage: {
    name: 'Apple iMessage (BlueBubbles)',
    description: 'Direct Apple ecosystem reach via local macOS BlueBubbles or AppleScript relay.',
    capabilities: ['iMessage Delivery', 'Tapbacks', 'SMS Fallback', 'Group Chats'],
  },
  email: {
    name: 'SMTP/IMAP Conversational Email',
    description: 'Reliable email intake and dispatch adapter turning structured agent threads into email digests.',
    capabilities: ['MIME Parsing', 'DKIM/SPF Signing', 'Attachment Parsing', 'HTML Formatting'],
  },
  matrix: {
    name: 'Matrix Federated Protocol',
    description: 'Decentralized federated communication supporting Olm/Megolm encryption and Matrix rooms.',
    capabilities: ['Federation', 'E2EE (Olm/Megolm)', 'Custom Room Aliases'],
  },
  feishu: {
    name: 'Lark / Feishu Enterprise',
    description: 'Lark Open Platform connector supporting interactive message cards and rich workplace bots.',
    capabilities: ['Message Cards', 'Corporate Directory', 'Audit Logs'],
  },
  'google-chat': {
    name: 'Google Workspace Chat',
    description: 'Google Chat API app supporting space webhooks, cards v2 format, and dialog popups.',
    capabilities: ['Cards v2', 'Space Mentions', 'Google Workspace Domain Security'],
  },
  irc: {
    name: 'IRC Protocol Adapter',
    description: 'Classic Internet Relay Chat client with SASL authentication and SSL/TLS socket security.',
    capabilities: ['SASL Auth', 'CTCP Support', 'Channel Modes'],
  },
  zalo: {
    name: 'Zalo Official Account',
    description: 'Zalo OA OpenAPI gateway for direct messaging and follower engagement.',
    capabilities: ['Official Account API', 'Follower Messages', 'Template Messages'],
  },
  wecom: {
    name: 'WeCom Enterprise',
    description: 'Tencent WeCom workplace bot with app message encryption and enterprise contacts.',
    capabilities: ['Workplace Contacts', 'Security Gatekeeper', 'Markdown Cards'],
  },
  weixin: {
    name: 'WeChat Official Account',
    description: 'WeChat public account messaging platform for broadcast and customized auto-replies.',
    capabilities: ['Menu Interactions', 'Passive Replies', 'Customer Service API'],
  },
  yuanbao: {
    name: 'Yuanbao Assistant Gateway',
    description: 'Specialized corporate assistant protocol connector for Tencent Yuanbao ecosystem.',
    capabilities: ['Corporate Dialogue', 'Knowledge Mesh Integration'],
  },
  sms: {
    name: 'Direct Cellular SMS Gateway',
    description: 'Local GSM hardware modem and direct cellular SMPP text messaging pipeline.',
    capabilities: ['GSM Hardware', 'SMPP Gateway', 'Offline Delivery'],
  },
  'home-assistant': {
    name: 'Home Assistant IoT Mesh',
    description: 'Smart home ecosystem bridge connecting voice and text agents to Home Assistant entities.',
    capabilities: ['Entity Control', 'State Subscriptions', 'Webhook Triggers', 'Service Calls'],
  },
  'voice-call': {
    name: 'PSTN Voice Call Trunk',
    description: 'Full-duplex SIP telephony engine handling incoming and outgoing autonomous voice calls.',
    capabilities: ['SIP Trunking', 'WebRTC Audio Bridge', 'DTMF Tones', 'Audio Transcoding'],
  },
  'google-meet': {
    name: 'Google Meet Audio Bridge',
    description: 'Real-time media stream participant bot joining Google Meet conference calls.',
    capabilities: ['Meeting Participation', 'Real-Time Audio In/Out', 'Caption Stream'],
  },
  line: {
    name: 'LINE Messaging API',
    description: 'Official LINE bot gateway supporting Flex Messages, rich menus, and beacon triggers.',
    capabilities: ['Flex Messages', 'LINE Pay Integration', 'Rich Menus'],
  },
  twitch: {
    name: 'Twitch Chat Bot',
    description: 'Twitch IRC and EventSub client for live broadcast moderation and interactive chat agent.',
    capabilities: ['Twitch EventSub', 'Channel Points Triggers', 'Chat Badges'],
  },
  qq: {
    name: 'Tencent QQ Guild Bot',
    description: 'Tencent QQ Open Platform guild bot supporting channel posts and direct messaging.',
    capabilities: ['QQ Guilds', 'Sub-channel Dispatch', 'At-Actions'],
  },
  'nextcloud-talk': {
    name: 'Nextcloud Talk Self-Hosted',
    description: 'Private cloud chat integration connecting directly to on-premise Nextcloud Talk instances.',
    capabilities: ['Self-Hosted Cloud', 'Chat Rooms', 'Internal Users'],
  },
  mattermost: {
    name: 'Mattermost DevOps Mesh',
    description: 'Secure open-source workplace messaging integration with incoming/outgoing webhooks.',
    capabilities: ['Slash Commands', 'Interactive Message Menus', 'DevOps Playbooks'],
  },
  'synology-chat': {
    name: 'Synology NAS Chat',
    description: 'Direct NAS-resident messaging gateway connecting local Synology Chat channels to agents.',
    capabilities: ['Local NAS Host', 'On-Premises Data', 'Custom Webhooks'],
  },
  clickclack: {
    name: 'ClickClack Protocol',
    description: 'Lightweight low-bandwidth agent-to-human terminal chat protocol.',
    capabilities: ['Terminal UI', 'P2P Sockets', 'Low Overhead'],
  },
  nostr: {
    name: 'Nostr Decentralized Relay',
    description: 'Censorship-resistant decentralized protocol based on cryptographic relays and keypairs (NIP-04/NIP-17).',
    capabilities: ['NIP-04 Direct Messages', 'NIP-17 Private Direct Messages', 'Relay Mesh'],
  },
  a2a: {
    name: 'Agent-to-Agent (A2A) Mesh',
    description: 'Direct sovereign agent inter-communication protocol for distributed multi-machine swarms.',
    capabilities: ['Mutual TLS', 'Task Delegation', 'Memory Synchronization', 'Heartbeat Gossip'],
  },
  ntfy: {
    name: 'ntfy.sh Push Dispatcher',
    description: 'Ultra-lightweight HTTP-based pub-sub push notification service to iOS and Android phones.',
    capabilities: ['Instant Push Alerts', 'Action Buttons', 'Zero App Permissions Required'],
  },
  x: {
    name: 'X (formerly Twitter) Direct Messages',
    description: 'X API v2 client for enterprise direct messaging automation and mention streaming.',
    capabilities: ['DM Conversations', 'Media Attachments', 'Mention Monitoring'],
  },
  twilio: {
    name: 'Twilio Cloud Telephony & SMS',
    description: 'Twilio Programmable Messaging and Voice REST API adapter with TwiML rendering.',
    capabilities: ['Global SMS/MMS', 'Twilio Voice', 'WhatsApp Twilio Sandbox', 'Phone Verification'],
  },
  zulip: {
    name: 'Zulip Topic-Based Messaging',
    description: 'Organized topic-based team chat integration with stream subscriptions and bot user tokens.',
    capabilities: ['Topic Threading', 'Stream Subscriptions', 'Narrow Queries', 'Custom Emoji'],
  },
};

function loadStoredChannelConfigs(): Record<string, ChannelConfigRecord> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_CHANNELS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, ChannelConfigRecord>;
      }
    }
  } catch (err) {
    console.warn('[ChannelsBus] Failed to read stored channel configs:', err);
  }
  return {};
}

function persistChannelConfigs(configs: Record<string, ChannelConfigRecord>): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LOCAL_STORAGE_CHANNELS_KEY, JSON.stringify(configs));
    } catch (err) {
      console.warn('[ChannelsBus] Failed to persist channel configs:', err);
    }
  }
}

// Global Atoms
export const $channelConfigs = atom<Record<string, ChannelConfigRecord>>(loadStoredChannelConfigs());
export const $activeChannelIdForConfig = atom<ChannelIdValue | null>(null);

/**
 * Generates dynamic MarketplaceItem entries for all 34 canonical channels from ChannelIdentifiers.ts.
 */
export function getDynamicChannelMarketplaceItems(): readonly MarketplaceItem[] {
  const configs = $channelConfigs.get();

  return PLATFORM_KEYS.map((key) => {
    const meta = CHANNEL_METADATA[key] || {
      name: `${key.toUpperCase()} Channel`,
      description: `Governed messaging adapter for ${key} platform.`,
      capabilities: ['Direct Messaging'],
    };

    const config = configs[key];
    const isInstalled = Boolean(config?.enabled || config?.credentials?.token || config?.credentials?.webhookUrl);
    const status = config?.enabled ? 'active' : isInstalled ? 'inactive' : undefined;

    return {
      id: `plugin-channel-${key}`,
      name: meta.name,
      category: 'plugins',
      section: 'channels',
      brandIcon: key,
      description: meta.description,
      installed: isInstalled,
      version: '2.0.0',
      author: 'Zavorth Core Gateway',
      capabilities: meta.capabilities,
      status,
    };
  });
}

export function saveChannelConfig(
  channelId: ChannelIdValue,
  credentials: ChannelCredentials,
  enabled = true
): void {
  const current = $channelConfigs.get();
  const updated = {
    ...current,
    [channelId]: {
      id: channelId,
      enabled,
      credentials,
      lastActiveAt: Date.now(),
    },
  };
  $channelConfigs.set(updated);
  persistChannelConfigs(updated);
}

export function toggleChannelEnabled(channelId: ChannelIdValue, nextState: boolean): void {
  const current = $channelConfigs.get();
  const existing = current[channelId];
  const updated = {
    ...current,
    [channelId]: {
      id: channelId,
      enabled: nextState,
      credentials: existing?.credentials ?? {},
      lastActiveAt: Date.now(),
    },
  };
  $channelConfigs.set(updated);
  persistChannelConfigs(updated);
}
