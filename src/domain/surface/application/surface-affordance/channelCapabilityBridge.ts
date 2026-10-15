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
      isAffordanceEnabled(profile, 'safe_markdown'),
    attachments: isAffordanceEnabled(profile, 'attachment'),
    qrLogin: isAffordanceEnabled(profile, 'qr_login'),
    threadBinding:
      isAffordanceEnabled(profile, 'threaded_followup') ||
      isAffordanceEnabled(profile, 'thread_binding'),
    fallbackText: true,
    reactions: isAffordanceEnabled(profile, 'reactions'),
    voiceReply: isAffordanceEnabled(profile, 'voice_reply'),
  };
}
