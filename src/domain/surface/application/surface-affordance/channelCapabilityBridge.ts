import type { ChannelCapabilitySupport } from '../../../../contracts/channel/ChannelCapabilityContract.js';
import type { SurfaceProfile } from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import { isAffordanceEnabled } from './SurfaceProfileRegistry.js';

/**
 * Thin F1 bridge: project a SurfaceProfile into the legacy ChannelCapabilitySupport shape.
 * Does not replace ZavorthChannelCapabilityAwarenessService — opt-in compatibility only.
 */
export function surfaceProfileToLegacySupport(
  profile: SurfaceProfile,
): ChannelCapabilitySupport {
  const buttons =
    isAffordanceEnabled(profile, 'inline_buttons') ||
    isAffordanceEnabled(profile, 'button_rows') ||
    isAffordanceEnabled(profile, 'url_button');
  const menus =
    isAffordanceEnabled(profile, 'select_menu') ||
    isAffordanceEnabled(profile, 'multi_select') ||
    isAffordanceEnabled(profile, 'list_picker') ||
    isAffordanceEnabled(profile, 'modal_form');

  return {
    buttons,
    menus,
    pagetion: true,
    tables: true,
    lists: true,
    safeMarkdown:
      profile.preset === 'chat-interactive' ||
      profile.preset === 'rich-app' ||
      // Capability gap: Slack/Teams render safe Markdown on a chat-basic profile;
      // no affordance separates them from the other chat-basic channels.
      profile.channel === 'slack' ||
      profile.channel === 'teams',
    attachments: isAffordanceEnabled(profile, 'attachment'),
    // Transport-specific (capability gap): QR-login pairing has no affordance.
    qrLogin: profile.channel === 'whatsapp' || profile.channel === 'web',
    // Transport-specific (capability gap): thread binding is per transport
    // (web yes, desktop no), so only the affordance part is capability-derived.
    threadBinding:
      isAffordanceEnabled(profile, 'threaded_followup') ||
      profile.channel === 'discord' ||
      profile.channel === 'slack' ||
      profile.channel === 'teams' ||
      profile.channel === 'web',
    fallbackText: true,
    reactions: isAffordanceEnabled(profile, 'reactions'),
    voiceReply: isAffordanceEnabled(profile, 'voice_reply'),
  };
}
