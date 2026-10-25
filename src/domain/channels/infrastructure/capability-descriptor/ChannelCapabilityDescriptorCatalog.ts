/**
 * Channel capability descriptor catalog.
 *
 * Each channel declares its own platform capability descriptor in its
 * transport directory (readiness, transport, env keys, and operator
 * notes). This catalog maps channel id -> declared descriptor; the
 * platform capability service consults it by id and never names a
 * channel — a new channel works by declaring its descriptor here.
 */

import type { CapabilityDescriptor, PlatformCapabilityRuntime } from '../../../../domain/ecosystem/platform-capability/PlatformCapabilityTypes.js';
import { describeTelegramCapability } from '../transports/telegram/telegramCapabilityDescriptor.js';
import { describeDiscordCapability } from '../transports/discord/discordCapabilityDescriptor.js';
import { describeWhatsAppCapability } from '../transports/whatsapp/whatsappCapabilityDescriptor.js';
import { describeInstagramCapability } from '../transports/instagram/instagramCapabilityDescriptor.js';
import { describeSlackCapability } from '../transports/slack/slackCapabilityDescriptor.js';
import { describeSignalCapability } from '../transports/signal/signalCapabilityDescriptor.js';
import { describeIMessageCapability } from '../transports/imessage/imessageCapabilityDescriptor.js';
import { describeTeamsCapability } from '../transports/teams/teamsCapabilityDescriptor.js';
import { describeEmailCapability } from '../transports/email/emailCapabilityDescriptor.js';

export type ChannelCapabilityDescriptor = {
  channelId: string;
  describe: (runtime: PlatformCapabilityRuntime) => CapabilityDescriptor;
};

const BUILTIN_CHANNEL_CAPABILITY_DESCRIPTORS: Record<string, ChannelCapabilityDescriptor> = {
  telegram: { channelId: 'telegram', describe: describeTelegramCapability },
  discord: { channelId: 'discord', describe: describeDiscordCapability },
  whatsapp: { channelId: 'whatsapp', describe: describeWhatsAppCapability },
  instagram: { channelId: 'instagram', describe: describeInstagramCapability },
  slack: { channelId: 'slack', describe: describeSlackCapability },
  signal: { channelId: 'signal', describe: describeSignalCapability },
  imessage: { channelId: 'imessage', describe: describeIMessageCapability },
  teams: { channelId: 'teams', describe: describeTeamsCapability },
  email: { channelId: 'email', describe: describeEmailCapability },
};

/** Get the capability descriptor declared by a channel. Returns null when undeclared. */
export function getChannelCapabilityDescriptor(channelId: string): ChannelCapabilityDescriptor | null {
  const key = String(channelId || '').trim().toLowerCase();
  if (!key) {
    return null;
  }
  return BUILTIN_CHANNEL_CAPABILITY_DESCRIPTORS[key] ?? null;
}

/** List the channels that have declared a capability descriptor. */
export function listChannelCapabilityDescriptorIds(): string[] {
  return Object.keys(BUILTIN_CHANNEL_CAPABILITY_DESCRIPTORS).sort();
}
