/**
 * Surface affordance catalog contract.
 * Surfaces declare capabilities via presets with optional overrides.
 * Does not replace SurfaceResponse — profiles describe what a surface can render.
 */

import type { IntelligenceTrustMode } from '../native/IntelligenceFabricContract.js';
import type { SurfaceRenderTarget } from './SurfaceResponseContract.js';
import type { ChannelCapabilityNativeMode } from '../channel/ChannelCapabilityContract.js';

export const SURFACE_AFFORDANCE_CONTRACT_VERSION = 'surface-affordance/v1' as const;

export type SurfaceAffordanceId =
  | 'text'
  | 'inline_buttons'
  | 'button_rows'
  | 'select_menu'
  | 'multi_select'
  | 'modal_form'
  | 'quick_replies'
  | 'list_picker'
  | 'reactions'
  | 'slash_commands'
  | 'threaded_followup'
  | 'rich_embed_card'
  | 'progress_live_edit'
  | 'ephemeral_notice'
  | 'attachment'
  | 'image'
  | 'url_button'
  | 'copy_to_clipboard'
  | 'keyboard_shortcuts'
  | 'voice_reply'
  | 'unified_gateway_ingress'
  | 'programmatic_operator_actions'
  | 'terminal_command_actions'
  | 'deep_link_routes'
  | 'callback_action_payloads'
  | 'compact_presentation'
  | 'first_class_task_source'
  | 'safe_markdown'
  | 'qr_login'
  | 'thread_binding';

export const SURFACE_AFFORDANCE_IDS: readonly SurfaceAffordanceId[] = [
  'text',
  'inline_buttons',
  'button_rows',
  'select_menu',
  'multi_select',
  'modal_form',
  'quick_replies',
  'list_picker',
  'reactions',
  'slash_commands',
  'threaded_followup',
  'rich_embed_card',
  'progress_live_edit',
  'ephemeral_notice',
  'attachment',
  'image',
  'url_button',
  'copy_to_clipboard',
  'keyboard_shortcuts',
  'voice_reply',
  'unified_gateway_ingress',
  'programmatic_operator_actions',
  'terminal_command_actions',
  'deep_link_routes',
  'callback_action_payloads',
  'compact_presentation',
  'first_class_task_source',
  'safe_markdown',
  'qr_login',
  'thread_binding',
] as const;

export type SurfaceAffordanceLimit = {
  maxPerRow?: number;
  maxTotal?: number;
  callbackBytes?: number;
  maxTextLength?: number;
  /** Declared base path prefix for deep-link route actions (deep_link_routes). */
  routePrefix?: string;
  /** Declared callback wire-protocol id (callback_action_payloads). */
  protocolId?: string;
};

/** false = disabled; true = enabled without special limits; object = enabled with limits */
export type SurfaceAffordanceState = false | true | SurfaceAffordanceLimit;

export type SurfaceAffordanceMap = Partial<Record<SurfaceAffordanceId, SurfaceAffordanceState>>;

export type SurfaceProfilePresetId =
  | 'chat-basic'
  | 'chat-interactive'
  | 'rich-app'
  | 'cli';

export type SurfaceChannelId =
  | 'telegram'
  | 'discord'
  | 'whatsapp'
  | 'signal'
  | 'imessage'
  | 'cli'
  | 'web'
  | 'slack'
  | 'instagram'
  | 'teams'
  | 'email'
  | 'desktop'
  | 'api'
  | 'plain'
  | 'chat'
  | 'mobile'
  | 'system';

/**
 * Runtime mirror of the surface channel vocabulary. This is not capability
 * data: no channel's affordances or limits are stored here. It only names the
 * ids the surface layer can put on a profile. Channel plugins declare their
 * own profiles and are adopted at registration.
 */
export const SURFACE_CHANNEL_IDS = [
  'telegram',
  'discord',
  'whatsapp',
  'signal',
  'imessage',
  'cli',
  'web',
  'slack',
  'instagram',
  'teams',
  'email',
  'desktop',
  'api',
  'plain',
  'chat',
  'mobile',
  'system',
] as const satisfies readonly SurfaceChannelId[];

export type SurfaceProfile = {
  id: string;
  channel: SurfaceChannelId;
  label: string;
  contractVersion: typeof SURFACE_AFFORDANCE_CONTRACT_VERSION;
  preset: SurfaceProfilePresetId;
  affordances: SurfaceAffordanceMap;
  fallbackOrder: SurfaceAffordanceId[];
  renderTarget: SurfaceRenderTarget;
  limits: {
    maxTextLength: number;
    maxActionsPerRow: number;
    maxButtons: number;
  };
  /** Declared native render mode (payload variant). Absent = fail-closed plain rendering. */
  nativeMode?: ChannelCapabilityNativeMode;
  /**
   * Governance defaults declared per preset. Overridable per channel at
   * registration; always materialized by the registry. Replaces name-based
   * trust/approval/sandbox decisions by surface name in business logic.
   */
  defaultTrustMode?: IntelligenceTrustMode;
  isSharedPublicSpace?: boolean;
  /** Optional display alias used by some projection consumers. */
  displayName?: string | null;
  metadata?: Record<string, unknown>;
};

export type RegisterSurfaceProfileInput = {
  id: string;
  channel?: SurfaceChannelId;
  label?: string;
  preset?: SurfaceProfilePresetId;
  overrides?: Partial<{
    affordances: SurfaceAffordanceMap;
    fallbackOrder: SurfaceAffordanceId[];
    limits: Partial<SurfaceProfile['limits']>;
    renderTarget: SurfaceRenderTarget | string;
    /** Declared native render mode (payload variant). */
    nativeMode: ChannelCapabilityNativeMode;
    defaultTrustMode: IntelligenceTrustMode;
    isSharedPublicSpace: boolean;
    /** Display alias declared by the channel (presentation identity). */
    displayName: string | null;
    /** Adapter-declared metadata consulted by consumers (e.g. identityHints). */
    metadata: Record<string, unknown>;
  }>;
};

/**
 * Compatibility helper used by F2 ProjectionPolicy.
 * Supports F1 states (`true` | `false` | limit object) and legacy `{ enabled }` shapes.
 */
export function isSurfaceAffordanceEnabled(
  profile: { affordances?: SurfaceAffordanceMap | Record<string, unknown> | null } | null | undefined,
  id: SurfaceAffordanceId | string,
): boolean {
  const raw = profile?.affordances?.[id as SurfaceAffordanceId];
  if (raw === true) return true;
  if (raw === false || raw == null) return false;
  if (typeof raw === 'object' && raw !== null && 'enabled' in raw) {
    return Boolean((raw as { enabled?: unknown }).enabled);
  }
  // SurfaceAffordanceLimit object ⇒ enabled with limits
  if (typeof raw === 'object') return true;
  return Boolean(raw);
}
