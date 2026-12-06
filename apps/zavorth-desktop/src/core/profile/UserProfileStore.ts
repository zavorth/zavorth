import { atom } from 'nanostores';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';

export type ProfileAvatarPresetId = 'graphite' | 'emerald' | 'cobalt' | 'sunset' | 'violet';

export interface ProfileVisibilitySettings {
  readonly showUsageStats: boolean;
  readonly showActivityGraph: boolean;
  readonly showTopPlugins: boolean;
  readonly showInsights: boolean;
}

export interface UserProfileState {
  readonly displayName: string;
  readonly handle: string;
  readonly bio: string;
  readonly avatarPreset: ProfileAvatarPresetId;
  readonly avatarDataUrl: string | null;
  readonly isPrivate: boolean;
  readonly visibility: ProfileVisibilitySettings;
}

const STORAGE_KEY = 'zavorth:desktop:user-profile:v1';

export const PROFILE_AVATAR_PRESETS: readonly {
  readonly id: ProfileAvatarPresetId;
  readonly label: string;
  readonly gradient: string;
}[] = [
  { id: 'graphite', label: 'Graphite', gradient: 'linear-gradient(135deg, #52525b, #27272a)' },
  { id: 'emerald', label: 'Emerald', gradient: 'linear-gradient(135deg, #34d399, #059669)' },
  { id: 'cobalt', label: 'Cobalt', gradient: 'linear-gradient(135deg, #60a5fa, #2563eb)' },
  { id: 'sunset', label: 'Sunset', gradient: 'linear-gradient(135deg, #fb923c, #e11d48)' },
  { id: 'violet', label: 'Amethyst', gradient: 'linear-gradient(135deg, #a78bfa, #7c3aed)' },
];

const DEFAULT_PROFILE: UserProfileState = {
  displayName: 'Zavorth Operator',
  handle: '@operator',
  bio: '',
  avatarPreset: 'graphite',
  avatarDataUrl: null,
  isPrivate: true,
  visibility: {
    showUsageStats: true,
    showActivityGraph: true,
    showTopPlugins: true,
    showInsights: true,
  },
};

function sanitizeProfile(raw: unknown): UserProfileState {
  if (!raw || typeof raw !== 'object') return DEFAULT_PROFILE;
  const rec = raw as Record<string, unknown>;
  const vis = (rec.visibility && typeof rec.visibility === 'object'
    ? (rec.visibility as Record<string, unknown>)
    : {}) as Record<string, unknown>;

  const presetRaw = typeof rec.avatarPreset === 'string' ? rec.avatarPreset : 'graphite';
  const validPreset = PROFILE_AVATAR_PRESETS.some((p) => p.id === presetRaw)
    ? (presetRaw as ProfileAvatarPresetId)
    : 'graphite';

  return {
    displayName:
      typeof rec.displayName === 'string' && rec.displayName.trim().length > 0
        ? rec.displayName.trim().slice(0, 64)
        : DEFAULT_PROFILE.displayName,
    handle:
      typeof rec.handle === 'string' && rec.handle.trim().length > 0
        ? (rec.handle.trim().startsWith('@') ? rec.handle.trim() : `@${rec.handle.trim()}`).slice(0, 36)
        : DEFAULT_PROFILE.handle,
    bio: typeof rec.bio === 'string' ? rec.bio.slice(0, 220) : '',
    avatarPreset: validPreset,
    avatarDataUrl:
      typeof rec.avatarDataUrl === 'string' && rec.avatarDataUrl.startsWith('data:image/')
        ? rec.avatarDataUrl
        : null,
    isPrivate: typeof rec.isPrivate === 'boolean' ? rec.isPrivate : true,
    visibility: {
      showUsageStats: typeof vis.showUsageStats === 'boolean' ? vis.showUsageStats : true,
      showActivityGraph: typeof vis.showActivityGraph === 'boolean' ? vis.showActivityGraph : true,
      showTopPlugins: typeof vis.showTopPlugins === 'boolean' ? vis.showTopPlugins : true,
      showInsights: typeof vis.showInsights === 'boolean' ? vis.showInsights : true,
    },
  };
}

function readLocalProfile(): UserProfileState {
  if (typeof window === 'undefined') return DEFAULT_PROFILE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    return sanitizeProfile(JSON.parse(raw));
  } catch {
    return DEFAULT_PROFILE;
  }
}

export const $userProfile = atom<UserProfileState>(readLocalProfile());

export function updateUserProfile(next: UserProfileState): void {
  const sanitized = sanitizeProfile(next);
  $userProfile.set(sanitized);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Storage quota fallback: keep in-memory state active.
    }
  }
  void fetchGatewayHttpJson<unknown>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(sanitized),
    timeoutMs: 3000,
  }).catch(() => {
    // Host sync is optional; local-first profile remains authoritative offline.
  });
}

export async function syncUserProfileFromHost(): Promise<void> {
  try {
    const remote = await fetchGatewayHttpJson<unknown>('/api/profile', { timeoutMs: 3000 });
    if (remote && typeof remote === 'object') {
      const merged = sanitizeProfile(remote);
      $userProfile.set(merged);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } catch {
          // Ignore storage quota errors.
        }
      }
    }
  } catch {
    // Graceful local-first degradation when host is offline or route absent.
  }
}
