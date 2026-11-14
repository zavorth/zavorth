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

type BuiltinChannelSpec = {
  channel: SurfaceChannelId;
  label: string;
  preset: SurfaceProfilePresetId;
  renderTarget: SurfaceRenderTarget;
  nativeMode?: ChannelCapabilityNativeMode;
  overrides?: RegisterSurfaceProfileInput['overrides'];
};

const BUILTIN_CHANNEL_SPECS: BuiltinChannelSpec[] = [
  {
    channel: CHANNEL_IDS.telegram,
    label: 'Telegram',
    preset: 'chat-interactive',
    renderTarget: CHANNEL_IDS.telegram,
    nativeMode: 'inline_keyboard',
    overrides: {
      affordances: {
        compact_presentation: { maxTextLength: 420 },
        callback_action_payloads: { protocolId: 'telegram_callback_ack' },
        first_class_task_source: true,
      },
        metadata: {
          identityHints: { linkedBy: 'telegram-gateway', verificationMethod: 'telegram-auth-guard' },
          dispatchLinkedBy: 'telegram-auth',
          dispatchVerificationMethod: 'telegram-auth-guard',
        },
    },
  },
  {
    channel: CHANNEL_IDS.discord,
    label: 'Discord',
    preset: 'chat-interactive',
    renderTarget: CHANNEL_IDS.discord,
    nativeMode: 'action_row_components',
    overrides: {
      affordances: {
        inline_buttons: { maxPerRow: 5, maxTotal: 25, callbackBytes: 100 },
        select_menu: true,
        // Discord declares its own unified gateway ingress; any future channel
        // enables the same flow by declaring this affordance in its profile.
        unified_gateway_ingress: true,
        thread_binding: true,
      },
      limits: {
        maxActionsPerRow: 5,
        maxButtons: 25,
      },
        metadata: {
          identityHints: { linkedBy: 'discord-gateway', verificationMethod: 'discord-runtime' },
          dispatchLinkedBy: 'discord-bridge',
          dispatchVerificationMethod: 'discord-bridge-signature',
        },
    },
  },
  {
    channel: 'whatsapp',
    label: 'WhatsApp',
    preset: 'chat-basic',
    renderTarget: 'whatsapp',
    nativeMode: 'structured_text_fallback',
    overrides: {
      affordances: {
        qr_login: true,
      },
      limits: {
        maxTextLength: 3500,
      },
        metadata: {
          identityHints: { linkedBy: 'whatsapp-gateway', verificationMethod: 'whatsapp-session' },
          dispatchLinkedBy: 'whatsapp-gateway',
          dispatchVerificationMethod: 'whatsapp-session',
        },
    },
  },
  {
    channel: 'signal',
    label: 'Signal',
    preset: 'chat-basic',
    renderTarget: 'signal',
    nativeMode: 'structured_text_fallback',
    overrides: {
      limits: {
        maxTextLength: 1800,
      },
    },
  },
  {
    channel: 'imessage',
    label: 'iMessage',
    preset: 'chat-basic',
    renderTarget: 'imessage',
    nativeMode: 'structured_text_fallback',
    overrides: {
      limits: {
        maxTextLength: 1800,
      },
    },
  },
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
    channel: 'slack',
    label: 'Slack',
    preset: 'chat-basic',
    renderTarget: 'slack',
    nativeMode: 'structured_text_fallback',
    overrides: {
      affordances: {
        safe_markdown: true,
        thread_binding: true,
      },
      limits: {
        maxTextLength: 3000,
      },
    },
  },
  {
    channel: 'teams',
    label: 'Teams',
    preset: 'chat-basic',
    renderTarget: 'teams',
    nativeMode: 'structured_text_fallback',
    overrides: {
      affordances: {
        safe_markdown: true,
        thread_binding: true,
      },
      limits: {
        maxTextLength: 3000,
      },
    },
  },
  {
    channel: 'email',
    label: 'Email',
    preset: 'chat-basic',
    renderTarget: 'email',
    nativeMode: 'structured_text_fallback',
    overrides: {
      limits: {
        maxTextLength: 8000,
      },
    },
  },
  {
    channel: 'instagram',
    label: 'Instagram',
    preset: 'chat-basic',
    renderTarget: 'instagram',
    nativeMode: 'structured_text_fallback',
    overrides: {
      limits: {
        maxTextLength: 3500,
      },
    },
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

const VALID_CHANNELS = new Set<SurfaceChannelId>(
  BUILTIN_CHANNEL_SPECS.map((spec) => spec.channel),
);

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

function seedBuiltins(): void {
  builtinProfiles.clear();
  for (const spec of BUILTIN_CHANNEL_SPECS) {
    const profile = buildProfileFromInput({
      id: spec.channel,
      channel: spec.channel,
      label: spec.label,
      preset: spec.preset,
      overrides: {
        ...(spec.overrides ?? {}),
        renderTarget: spec.overrides?.renderTarget ?? spec.renderTarget,
        nativeMode: spec.nativeMode,
      },
    });
    profile.renderTarget = coerceRenderTarget(
      spec.overrides?.renderTarget ?? spec.renderTarget,
      spec.channel,
    );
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
