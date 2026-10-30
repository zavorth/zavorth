/**
 * Channel-agnostic capability predicates derived from SurfaceProfile affordances.
 * Callers branch on what a surface can do (capabilities), never on channel names.
 * All functions are pure and return false (or 'text' for the interaction mode)
 * when the profile is null or undefined.
 */

import {
  isSurfaceAffordanceEnabled,
  type SurfaceAffordanceId,
  type SurfaceProfile,
} from '../../../../contracts/surface/SurfaceAffordanceContract.js';

export type SurfaceInteractionMode = 'widgets' | 'select' | 'text';

const INTERACTIVE_WIDGET_AFFORDANCES: readonly SurfaceAffordanceId[] = [
  'inline_buttons',
  'select_menu',
  'multi_select',
  'modal_form',
  'quick_replies',
  'list_picker',
  'rich_embed_card',
];

const RICH_APP_AFFORDANCES: readonly SurfaceAffordanceId[] = [
  'modal_form',
  'rich_embed_card',
  'copy_to_clipboard',
];

const SELECT_MODE_AFFORDANCES: ReadonlySet<SurfaceAffordanceId> = new Set([
  'select_menu',
  'multi_select',
]);

const WIDGET_MODE_AFFORDANCES: ReadonlySet<SurfaceAffordanceId> = new Set([
  'inline_buttons',
  'button_rows',
  'quick_replies',
  'list_picker',
  'modal_form',
  'rich_embed_card',
  'url_button',
]);

function hasAnyEnabledAffordance(
  profile: SurfaceProfile | null | undefined,
  ids: readonly SurfaceAffordanceId[],
): boolean {
  return ids.some((id) => isSurfaceAffordanceEnabled(profile, id));
}

/** Text-first surface (WhatsApp/Signal/SMS/CLI): no interactive widget affordance enabled. */
export function isPlainTextSurface(profile: SurfaceProfile | null | undefined): boolean {
  if (!profile) return false;
  return !hasAnyEnabledAffordance(profile, INTERACTIVE_WIDGET_AFFORDANCES);
}

export function isInteractiveWidgetSurface(profile: SurfaceProfile | null | undefined): boolean {
  return hasAnyEnabledAffordance(profile, INTERACTIVE_WIDGET_AFFORDANCES);
}

export function isRichAppSurface(profile: SurfaceProfile | null | undefined): boolean {
  return hasAnyEnabledAffordance(profile, RICH_APP_AFFORDANCES);
}

/** Highest-preference enabled affordance in fallbackOrder, classified as a coarse interaction mode. */
export function getPrimaryInteractionMode(
  profile: SurfaceProfile | null | undefined,
): SurfaceInteractionMode {
  if (!profile) return 'text';
  for (const id of profile.fallbackOrder) {
    if (!isSurfaceAffordanceEnabled(profile, id)) continue;
    if (SELECT_MODE_AFFORDANCES.has(id)) return 'select';
    if (WIDGET_MODE_AFFORDANCES.has(id)) return 'widgets';
  }
  return 'text';
}

export function supportsText(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'text');
}

export function supportsSlashCommands(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'slash_commands');
}

export function supportsInlineButtons(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'inline_buttons');
}

export function supportsButtonRows(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'button_rows');
}

export function supportsSelectMenu(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'select_menu');
}

export function supportsMultiSelect(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'multi_select');
}

export function supportsModalForm(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'modal_form');
}

export function supportsQuickReplies(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'quick_replies');
}

export function supportsListPicker(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'list_picker');
}

export function supportsRichEmbedCard(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'rich_embed_card');
}

export function supportsReactions(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'reactions');
}

export function supportsThreadedFollowup(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'threaded_followup');
}

/** Maps to the progress_live_edit affordance (live-editable progress output). */
export function supportsProgressFeedback(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'progress_live_edit');
}

export function supportsEphemeralNotice(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'ephemeral_notice');
}

export function supportsAttachment(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'attachment');
}

export function supportsImages(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'image');
}

export function supportsUrlButton(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'url_button');
}

export function supportsCopyToClipboard(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'copy_to_clipboard');
}

export function supportsKeyboardShortcuts(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'keyboard_shortcuts');
}

export function supportsVoiceReply(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'voice_reply');
}

/**
 * Channel declares that its raw (non-slash-command) messages may enter through
 * the unified gateway ingress. The adapter/profile declares this affordance,
 * so the orchestrator never needs to know a channel by name.
 */
export function supportsUnifiedGatewayIngress(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'unified_gateway_ingress');
}

/**
 * Surface can animate how generated content enters the screen. Declared by the
 * profile (rich app surfaces enable it), never inferred from a channel name,
 * so any present or future surface opts in by declaring the affordance.
 */
export function supportsAnimatedEntrance(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'animated_entrance');
}

export function supportsCitationPills(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'citation_pills');
}

export function supportsCitationDrawer(profile: SurfaceProfile | null | undefined): boolean {
  return isSurfaceAffordanceEnabled(profile, 'citation_drawer');
}


