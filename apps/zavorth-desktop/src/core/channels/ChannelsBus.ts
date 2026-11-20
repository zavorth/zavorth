import { atom, computed } from 'nanostores';
import type { MarketplaceItem } from '@zavorth/ui';
import {
  CHANNEL_IDS,
  PLATFORM_KEYS,
  type ChannelIdValue,
} from '../../../../../src/domain/channels/catalog/ChannelIdentifiers';

const CHANNELS_STORAGE_KEY = 'zavorth:desktop:channels:v1';

export interface ChannelConfig {
  readonly botToken?: string;
  readonly apiKey?: string;
  readonly webhookUrl?: string;
  readonly phoneNumber?: string;
  readonly targetRoomId?: string;
  readonly serverUrl?: string;
}

export interface ChannelRecord {
  readonly id: ChannelIdValue;
  readonly name: string;
  readonly description: string;
  readonly brandIcon: string;
  readonly installed: boolean;
  readonly status: 'active' | 'inactive' | 'error';
  readonly version: string;
  readonly author: string;
  readonly capabilities: readonly string[];
  readonly config: ChannelConfig;
  readonly updatedAt: string;
}

/** Human-readable friendly titles for the 34 canonical channels. */
const CHANNEL_TITLES: Record<ChannelIdValue, string> = {
  telegram: 'Telegram Bot',
  discord: 'Discord Gateway',
  whatsapp: 'WhatsApp Business',
  instagram: 'Instagram Direct',
  slack: 'Slack App',
  signal: 'Signal Messenger',
  imessage: 'iMessage Bridge',
  teams: 'Microsoft Teams',
  email: 'Email (SMTP/IMAP)',
  matrix: 'Matrix Protocol',
  feishu: 'Feishu / Lark',
  'google-chat': 'Google Chat',
  irc: 'IRC Network',
  zalo: 'Zalo OA',
  wecom: 'WeCom Enterprise',
  weixin: 'WeChat Official',
  yuanbao: 'Tencent Yuanbao',
  sms: 'SMS Gateway (Twilio)',
  'home-assistant': 'Home Assistant',
  'voice-call': 'Voice Call SIP',
  'google-meet': 'Google Meet Bot',
  line: 'LINE Messaging',
  twitch: 'Twitch Chat',
  qq: 'QQ Bot',
  'nextcloud-talk': 'Nextcloud Talk',
  mattermost: 'Mattermost Hub',
  'synology-chat': 'Synology Chat',
  clickclack: 'ClickClack Protocol',
  nostr: 'Nostr Relay',
  a2a: 'Agent-to-Agent (A2A)',
  ntfy: 'ntfy.sh Push',
  x: 'X (Twitter) DM',
  twilio: 'Twilio Multi-Channel',
  zulip: 'Zulip Stream',
};

/** Descriptions for each channel explaining its integration role. */
const CHANNEL_DESCRIPTIONS: Record<ChannelIdValue, string> = {
  telegram: 'Bilateral communication through official Telegram Bot API and long polling.',
  discord: 'Discord bot gateway with voice, thread, and reaction triggers.',
  whatsapp: 'Official WhatsApp Business Cloud API connector with template support.',
  instagram: 'Instagram Graph API for direct messaging and creator accounts.',
  slack: 'Enterprise Slack Socket Mode integration with interactive blocks.',
  signal: 'Encrypted end-to-end messaging bridge via signal-cli daemon.',
  imessage: 'macOS AppleScript / BlueBubbles local bridge for native iMessage.',
  teams: 'Microsoft Graph Bot Framework connection for Azure enterprise tenants.',
  email: 'Reliable RFC 5322 email inbox monitor and SMTP outgoing mailer.',
  matrix: 'Decentralized Matrix federation with end-to-end encryption (Olm/Megolm).',
  feishu: 'Enterprise collaboration for ByteDance Lark/Feishu open platform.',
  'google-chat': 'Google Workspace chat bot webhook and service account subscriber.',
  irc: 'Traditional Internet Relay Chat protocol adapter with SASL authentication.',
  zalo: 'Official Zalo OA connector for Southeast Asian messaging flows.',
  wecom: 'Tencent WeCom enterprise webhook and callback receiver.',
  weixin: 'WeChat official accounts and mini-program customer service connector.',
  yuanbao: 'Tencent Yuanbao conversational agent connector.',
  sms: 'Direct telecom SMS messaging gateway powered by Twilio SMS API.',
  'home-assistant': 'Home automation bus notifications and entity command state triggers.',
  'voice-call': 'Inbound and outbound SIP VoIP voice telephony orchestrator.',
  'google-meet': 'Google Meet audio/video attendance bridge and live captions receiver.',
  line: 'LINE Messaging API with rich message flex card responses.',
  twitch: 'Twitch IRC live stream chat moderation and interactive chat bot.',
  qq: 'Tencent QQ Official Open Platform guild and direct message adapter.',
  'nextcloud-talk': 'Self-hosted Nextcloud Talk chat and room webhook integration.',
  mattermost: 'Self-hosted Mattermost team collaboration webhook and bot adapter.',
  'synology-chat': 'Private cloud Synology Chat incoming/outgoing webhook channel.',
  clickclack: 'High-throughput terminal and RPC message transport.',
  nostr: 'Decentralized cryptographic Nostr relays with NIP-01 and NIP-04 DM.',
  a2a: 'Decentralized Autonomous Agent-to-Agent direct encrypted socket protocol.',
  ntfy: 'Zero-config push notifications via public or self-hosted ntfy servers.',
  x: 'Official X Developer API v2 for Direct Messages and mentions.',
  twilio: 'Unified Twilio communications hub covering SMS, MMS, and WhatsApp.',
  zulip: 'Zulip threaded team chat organization streams and bot listeners.',
};

/** Build initial 34 canonical channel records from ChannelIdentifiers. */
function buildInitialChannels(): Record<ChannelIdValue, ChannelRecord> {
  const result: Record<string, ChannelRecord> = {};
  const now = new Date().toISOString();

  for (const channelId of PLATFORM_KEYS) {
    result[channelId] = {
      id: channelId,
      name: CHANNEL_TITLES[channelId] || channelId,
      description: CHANNEL_DESCRIPTIONS[channelId] || `Official ${channelId} integration channel.`,
      brandIcon: channelId,
      installed: channelId === 'telegram' || channelId === 'discord', // Pre-activated defaults
      status: channelId === 'telegram' || channelId === 'discord' ? 'active' : 'inactive',
      version: '2.4.0',
      author: 'Zavorth',
      capabilities: ['bi-directional', 'streaming', 'markdown', 'media'],
      config: {},
      updatedAt: now,
    };
  }

  return result as Record<ChannelIdValue, ChannelRecord>;
}

/** Nanostores atom holding all channels. */
export const $channelsStore = atom<Record<ChannelIdValue, ChannelRecord>>({} as Record<ChannelIdValue, ChannelRecord>);

/** List view of all channels. */
export const $channelsList = computed($channelsStore, (map) => Object.values(map));

/** List of active / installed channels. */
export const $activeChannelsList = computed($channelsList, (list) => list.filter((c) => c.installed));

/** Initialize and load persisted channel configuration. */
export function initChannels(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(CHANNELS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<ChannelIdValue, ChannelRecord>;
        const initial = buildInitialChannels();
        const merged: Record<ChannelIdValue, ChannelRecord> = { ...initial };
        for (const [key, record] of Object.entries(parsed)) {
          if (key in initial) {
            const chKey = key as ChannelIdValue;
            merged[chKey] = {
              ...initial[chKey],
              ...record,
            };
          }
        }
        $channelsStore.set(merged);
        return;
      }
    }
  } catch (err) {
    console.warn('[ChannelsBus] Could not read channels from localStorage:', err);
  }

  $channelsStore.set(buildInitialChannels());
}

/** Persist channels state to localStorage. */
function persistChannels(current: Record<ChannelIdValue, ChannelRecord>): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CHANNELS_STORAGE_KEY, JSON.stringify(current));
    }
  } catch (err) {
    console.warn('[ChannelsBus] Could not persist channels to localStorage:', err);
  }
}

/**
 * Expose all 34 channels as MarketplaceItem entries under category 'plugins' and section 'channels'.
 * Used dynamically by MarketplaceBus to populate the Marketplace UI.
 */
export function getChannelPlugins(): readonly MarketplaceItem[] {
  const current = $channelsStore.get();
  // Ensure initialized if empty
  const map = Object.keys(current).length > 0 ? current : buildInitialChannels();

  return Object.values(map).map((ch) => ({
    id: `channel-${ch.id}`,
    name: ch.name,
    category: 'plugins',
    section: 'channels',
    brandIcon: ch.brandIcon,
    description: ch.description,
    installed: ch.installed,
    version: ch.version,
    author: ch.author,
    capabilities: ch.capabilities,
    status: ch.status,
    tools: [
      { id: 'send_message', name: 'Send Message', description: 'Send messages or replies to active threads', permission: 'allow' },
      { id: 'read_history', name: 'Read History', description: 'Read channel messages and conversation context', permission: 'allow' },
      { id: 'react_thread', name: 'React & Thread', description: 'Add reactions and manage thread replies', permission: 'approval' },
      { id: 'upload_media', name: 'Send Media', description: 'Share attachments, files, and images', permission: 'approval' },
    ],
  }));
}

/** Toggle install/enable status for a channel. */
export async function toggleChannelInstall(channelKeyOrPluginId: string, nextState: boolean): Promise<boolean> {
  const channelId = channelKeyOrPluginId.replace(/^channel-/, '') as ChannelIdValue;
  const current = $channelsStore.get();
  const target = current[channelId];
  if (!target) return false;

  const updated: ChannelRecord = {
    ...target,
    installed: nextState,
    status: nextState ? 'active' : 'inactive',
    updatedAt: new Date().toISOString(),
  };

  const next = { ...current, [channelId]: updated };
  $channelsStore.set(next);
  persistChannels(next);
  return true;
}

/** Update credentials and configuration for a channel. */
export function updateChannelConfig(channelId: ChannelIdValue, configUpdates: ChannelConfig): void {
  const current = $channelsStore.get();
  const target = current[channelId];
  if (!target) return;

  const updated: ChannelRecord = {
    ...target,
    config: {
      ...target.config,
      ...configUpdates,
    },
    updatedAt: new Date().toISOString(),
  };

  const next = { ...current, [channelId]: updated };
  $channelsStore.set(next);
  persistChannels(next);
}

// Auto-initialize on module load
initChannels();
