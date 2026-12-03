import {
  SURFACE_AFFORDANCE_CONTRACT_VERSION,
  isSurfaceAffordanceEnabled,
  type RegisterSurfaceProfileInput,
  type SurfaceAffordanceId,
  type SurfaceAffordanceLimit,
  type SurfaceAffordanceState,
  type SurfaceChannelId,
  type SurfaceProfile,
  type SurfaceProfilePresetId,
} from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import type { SurfaceRenderTarget } from '../../../../contracts/surface/SurfaceResponseContract.js';
import type { ChannelCapabilityNativeMode } from '../../../../contracts/channel/ChannelCapabilityContract.js';
import {
  getSurfacePresetDefinition,
  isAffordanceStateEnabled,
  resolveAffordances,
} from './SurfaceAffordancePresets.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';
import { CHANNEL_SURFACE_DECLARATIONS } from '../../../channels/catalog/ChannelSurfaceDeclarations.js';
import { toSurfaceProfileRegistration } from '../../../channels/application/plugins/ChannelSurfaceProfileRegistration.js';

/**
 * Host-owned surfaces: no channel plugin declares them, so the registry is
 * their only owner. Channel surfaces are NOT listed here — each channel's own
 * plugin declaration is the single source (see CHANNEL_SURFACE_DECLARATIONS).
 */
type HostSurfaceSpec = {
  channel: SurfaceChannelId;
  label: string;
  preset: SurfaceProfilePresetId;
  renderTarget: SurfaceRenderTarget;
  nativeMode?: ChannelCapabilityNativeMode;
  overrides?: RegisterSurfaceProfileInput['overrides'];
};

const HOST_SURFACE_SPECS: HostSurfaceSpec[] = [
  {
    channel: 'cli',
    label: 'CLI',
    preset: 'cli',
    renderTarget: 'cli',
    nativeMode: 'dense_cli',
    overrides: {
      displayName: 'Terminal',
      affordances: {
        terminal_command_actions: true,
        first_class_task_source: true,
      },
    },
  },
  {
    channel: 'web',
    label: 'Web',
    preset: 'rich-app',
    renderTarget: 'web',
    nativeMode: 'structured_text_fallback',
    overrides: {
      displayName: 'ZavorthControl',
      affordances: {
        deep_link_routes: { routePrefix: '/capabilities' },
        first_class_task_source: true,
        qr_login: true,
        thread_binding: true,
      },
      limits: {
        maxTextLength: 6000,
      },
        metadata: {
          identityHints: { linkedBy: 'web-session', verificationMethod: 'zavorthControl-auth' },
          dispatchLinkedBy: 'web-session',
          dispatchVerificationMethod: 'zavorthControl-auth',
        },
    },
  },
  {
    channel: 'desktop',
    label: 'Desktop',
    preset: 'rich-app',
    renderTarget: 'web',
    nativeMode: 'structured_text_fallback',
  },
  {
    channel: 'plain',
    label: 'Plain',
    preset: 'chat-basic',
    renderTarget: 'plain',
  },
  {
    // Programmatic ingress surface: strict posture by default.
    channel: 'api',
    label: 'API',
    preset: 'chat-basic',
    renderTarget: 'plain',
    overrides: {
      defaultTrustMode: 'enterprise',
      isSharedPublicSpace: false,
      affordances: {
        programmatic_operator_actions: true,
        deep_link_routes: { routePrefix: '/api/capabilities' },
      },
    },
  },
  {
    // Generic chat surface: compact chat copy with its own callback protocol.
    channel: 'chat',
    label: 'Chat',
    preset: 'chat-basic',
    renderTarget: 'plain',
    overrides: {
      affordances: {
        compact_presentation: { maxTextLength: 700 },
        callback_action_payloads: { protocolId: 'chat_callback_ack' },
      },
    },
  },
  {
    // Mobile companion surface: compact copy plus web-app deep-link routes.
    channel: 'mobile',
    label: 'Mobile',
    preset: 'chat-basic',
    renderTarget: 'plain',
    overrides: {
      affordances: {
        compact_presentation: { maxTextLength: 420 },
        deep_link_routes: { routePrefix: '/capabilities' },
      },
    },
  },
  {
    // Internal system surface: direct task-source attribution.
    channel: 'system',
    label: 'System',
    preset: 'chat-basic',
    renderTarget: 'plain',
    overrides: {
      affordances: {
        first_class_task_source: true,
      },
    },
  },
];

/** Channel aliases used by F2 / callers (`tg` → telegram, `terminal` → cli). */
const CHANNEL_ALIASES: Record<string, SurfaceChannelId> = {
  telegram: CHANNEL_IDS.telegram,
  tg: CHANNEL_IDS.telegram,
  discord: CHANNEL_IDS.discord,
  whatsapp: 'whatsapp',
  signal: 'signal',
  imessage: 'imessage',
  a2a: 'a2a',
  twilio: 'twilio',
  x: 'x',
  cli: 'cli',
  terminal: 'cli',
  web: 'web',
  desktop: 'desktop',
  slack: 'slack',
  instagram: 'instagram',
  teams: 'teams',
  email: 'email',
  plain: 'plain',
  text: 'plain',
};

const PLUGIN_CHANNEL_IDS = Object.keys(CHANNEL_SURFACE_DECLARATIONS) as SurfaceChannelId[];

const VALID_CHANNELS = new Set<SurfaceChannelId>([
  ...HOST_SURFACE_SPECS.map((spec) => spec.channel),
  ...PLUGIN_CHANNEL_IDS,
  'a2a',
  'twilio',
  'x',
]);

const VALID_RENDER_TARGETS = new Set<SurfaceRenderTarget>([
  'plain',
  'cli',
  CHANNEL_IDS.telegram,
  CHANNEL_IDS.discord,
  'slack',
  'whatsapp',
  'instagram',
  'teams',
  'email',
  'signal',
  'imessage',
  'a2a',
  'twilio',
  'x',
  'web',
]);

const builtinProfiles = new Map<string, SurfaceProfile>();
const customProfiles = new Map<string, SurfaceProfile>();

function defaultRenderTargetForChannel(channel: SurfaceChannelId): SurfaceRenderTarget {
  if (channel === 'desktop') return 'web';
  if (VALID_RENDER_TARGETS.has(channel as SurfaceRenderTarget)) {
    return channel as SurfaceRenderTarget;
  }
  return 'plain';
}

function coerceRenderTarget(
  value: SurfaceRenderTarget | string | undefined,
  channel: SurfaceChannelId,
): SurfaceRenderTarget {
  if (value && VALID_RENDER_TARGETS.has(value as SurfaceRenderTarget)) {
    return value as SurfaceRenderTarget;
  }
  return defaultRenderTargetForChannel(channel);
}

function inferChannelFromId(id: string): SurfaceChannelId {
  const normalized = normalizeChannelId(id);
  if (normalized && VALID_CHANNELS.has(normalized)) {
    return normalized;
  }
  return 'plain';
}

export function normalizeChannelId(channel: string): SurfaceChannelId | null {
  const key = String(channel || '')
    .trim()
    .toLowerCase();
  if (!key) return null;
  if (CHANNEL_ALIASES[key]) return CHANNEL_ALIASES[key];
  if (VALID_CHANNELS.has(key as SurfaceChannelId)) return key as SurfaceChannelId;
  return null;
}

function buildProfileFromInput(input: RegisterSurfaceProfileInput): SurfaceProfile {
  const preset: SurfaceProfilePresetId = input.preset ?? 'chat-basic';
  const presetDef = getSurfacePresetDefinition(preset);
  const channel = input.channel ?? inferChannelFromId(input.id);
  const overrides = input.overrides;

  const affordances = resolveAffordances(preset, overrides?.affordances);
  const fallbackOrder = overrides?.fallbackOrder
    ? [...overrides.fallbackOrder]
    : [...presetDef.fallbackOrder];
  const limits = {
    ...presetDef.limits,
    ...(overrides?.limits ?? {}),
  };
    const renderTarget = coerceRenderTarget(overrides?.renderTarget, channel);
    const label = input.label ?? channel.charAt(0).toUpperCase() + channel.slice(1);
    const displayName = overrides?.displayName ?? label;
  
    const nativeMode = (overrides as { nativeMode?: ChannelCapabilityNativeMode } | undefined)?.nativeMode;
    return {
      id: input.id,
      channel,
      label,
      displayName,
      contractVersion: SURFACE_AFFORDANCE_CONTRACT_VERSION,
      preset,
      affordances,
      fallbackOrder,
      renderTarget,
      limits,
      nativeMode,
      // Governance defaults: preset-declared, optionally overridden per channel.
      defaultTrustMode: overrides?.defaultTrustMode ?? presetDef.governance.defaultTrustMode,
      isSharedPublicSpace: overrides?.isSharedPublicSpace ?? presetDef.governance.isSharedPublicSpace,
      metadata: overrides?.metadata,
  };
}

/**
 * Built-in registrations: host surfaces from their specs, channel surfaces
 * through the exact mapping plugin adoption uses, so a channel renders
 * identically whether its plugin booted or not.
 */
function builtinRegistrations(): RegisterSurfaceProfileInput[] {
  const hostRegistrations = HOST_SURFACE_SPECS.map((spec) => ({
    id: spec.channel,
    channel: spec.channel,
    label: spec.label,
    preset: spec.preset,
    overrides: {
      ...(spec.overrides ?? {}),
      renderTarget: spec.overrides?.renderTarget ?? spec.renderTarget,
      nativeMode: spec.nativeMode,
    },
  }));
  const channelRegistrations = Object.entries(CHANNEL_SURFACE_DECLARATIONS).map(
    ([channel, entry]) => toSurfaceProfileRegistration(channel, entry.label, entry.declaration),
  );
  return [...hostRegistrations, ...channelRegistrations];
}

function seedBuiltins(): void {
  builtinProfiles.clear();
  for (const input of builtinRegistrations()) {
    const profile = buildProfileFromInput(input);
    profile.renderTarget = coerceRenderTarget(input.overrides?.renderTarget, profile.channel);
    builtinProfiles.set(profile.id, profile);
  }

  // F2 test / rich desktop helper: select_menu preferred over buttons for large choice sets.
  const richSelect = buildProfileFromInput({
    id: 'rich-select',
    channel: 'web',
    label: 'Rich select',
    preset: 'rich-app',
    overrides: {
      affordances: {
        inline_buttons: { maxPerRow: 2, maxTotal: 4, callbackBytes: 64 },
        select_menu: true,
      },
      fallbackOrder: ['select_menu', 'inline_buttons', 'slash_commands', 'text'],
      renderTarget: 'web',
    },
  });
  builtinProfiles.set(richSelect.id, richSelect);
}

seedBuiltins();

export function registerSurfaceProfile(input: RegisterSurfaceProfileInput): SurfaceProfile {
  if (!input?.id || typeof input.id !== 'string') {
    throw new Error('registerSurfaceProfile requires a non-empty id');
  }
  const profile = buildProfileFromInput(input);
  customProfiles.set(profile.id, profile);
  return profile;
}

export function getSurfaceProfile(id: string): SurfaceProfile | null {
  return customProfiles.get(id) ?? builtinProfiles.get(id) ?? null;
}

/**
 * The profile that was actually registered for a channel, or null when nobody
 * registered one.
 *
 * `resolveSurfaceProfileForChannel` always answers - for a channel it does
 * not know it synthesizes a "plain" profile, so projection never has to
 * branch on "no profile". A caller that must fail closed when no channel
 * plugin or surface owner declared the channel needs the honest answer
 * instead of that synthesized default: a built-in profile counts as a
 * declaration for the channels the product knows, and nothing counts for the
 * ones it does not.
 */
export function findRegisteredSurfaceProfile(channel: string): SurfaceProfile | null {
  const raw = String(channel ?? '').trim();
  if (!raw) return null;
  const key = raw.toLowerCase();
  const normalized = normalizeChannelId(raw);
  const channelId = normalized ?? key;

  const customById = customProfiles.get(raw) ?? customProfiles.get(key) ?? customProfiles.get(channelId);
  if (customById) return customById;
  for (const profile of customProfiles.values()) {
    if (profile.channel === channelId) return profile;
  }

  // A built-in profile declares the channels the product knows. For any other
  // channel the "plain" profile is a synthesized default, not a declaration.
  if (!normalized) return null;
  return builtinProfiles.get(channelId) ?? null;
}

export function listSurfaceProfiles(): SurfaceProfile[] {
  const byId = new Map<string, SurfaceProfile>();
  for (const profile of builtinProfiles.values()) {
    byId.set(profile.id, profile);
  }
  for (const profile of customProfiles.values()) {
    byId.set(profile.id, profile);
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function resolveSurfaceProfileForChannel(
  channel: SurfaceChannelId | string,
): SurfaceProfile {
  const normalized = normalizeChannelId(String(channel));
  const channelId = normalized ?? 'plain';

  // Custom registration by exact profile id or channel id first.
  const customById = customProfiles.get(String(channel)) ?? customProfiles.get(channelId);
  if (customById) {
    return customById;
  }
  for (const profile of customProfiles.values()) {
    if (profile.channel === channelId) {
      return profile;
    }
  }

  const builtin = builtinProfiles.get(channelId);
  if (builtin) {
    return builtin;
  }

  return buildProfileFromInput({
    id: channelId,
    channel: channelId,
    label: String(channel || channelId),
    preset: 'chat-basic',
  });
}

/**
 * Clears custom registrations while restoring built-in channel profiles.
 * Intended for unit tests only.
 */
export function resetSurfaceProfileRegistryForTests(): void {
  customProfiles.clear();
  seedBuiltins();
}

export function isAffordanceEnabled(profile: SurfaceProfile, id: SurfaceAffordanceId): boolean {
  return isAffordanceStateEnabled(profile.affordances[id]);
}

export function getAffordanceLimits(
  profile: SurfaceProfile,
  id: SurfaceAffordanceId,
): SurfaceAffordanceLimit | null {
  const state: SurfaceAffordanceState | undefined = profile.affordances[id];
  if (state === undefined || state === false || state === true) {
    return null;
  }
  return { ...state };
}

/** Snapshot clone of a builtin (safe for test constants). */
export function snapshotBuiltinProfile(id: string): SurfaceProfile {
  const profile = getSurfaceProfile(id);
  if (!profile) {
    throw new Error(`Unknown surface profile: ${id}`);
  }
  return {
    ...profile,
    affordances: { ...profile.affordances },
    fallbackOrder: [...profile.fallbackOrder],
    limits: { ...profile.limits },
    metadata: profile.metadata ? { ...profile.metadata } : undefined,
  };
}

export { isSurfaceAffordanceEnabled };
