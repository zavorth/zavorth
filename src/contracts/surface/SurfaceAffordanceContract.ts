/**
 * Surface affordance catalog contract.
 * Surfaces declare capabilities via presets with optional overrides.
 * Does not replace SurfaceResponse — profiles describe what a surface can render.
 */

import { CONTRACTS } from '../registry.js';
import type { IntelligenceTrustMode } from '../native/IntelligenceFabricContract.js';
import type { SurfaceRenderTarget } from './SurfaceResponseContract.js';
import type { ChannelCapabilityNativeMode } from '../channel/ChannelCapabilityContract.js';
import { CHANNEL_IDS } from '../../domain/channels/catalog/ChannelIdentifiers.js';

export const SURFACE_AFFORDANCE_CONTRACT_VERSION = CONTRACTS.SURFACE_AFFORDANCE;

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
  | 'thread_binding'
  | 'animated_entrance'
  | 'citation_pills'
  | 'citation_drawer'
  | 'interactive';

export const SURFACE_AFFORDANCE_IDS: readonly SurfaceAffordanceId[] = [
  'interactive',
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
  'animated_entrance',
  'citation_pills',
  'citation_drawer',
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
  | typeof CHANNEL_IDS.telegram
  | typeof CHANNEL_IDS.discord
  | 'whatsapp'
  | 'signal'
  | 'imessage'
  | 'a2a'
  | 'twilio'
  | 'x'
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

export type { SurfaceReadinessResult } from '../../domain/channels/infrastructure/gateway/ChannelGatewayRegistry.js';
