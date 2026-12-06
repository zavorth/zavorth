import { atom } from 'nanostores';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';

export type ProfileAvatarPresetId = 'mesh-graphite' | 'rings-emerald' | 'dots-cobalt' | 'waves-sunset' | 'prism-violet';
export type ProfileAvatarShape = 'circle' | 'squircle' | 'hexagon';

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
  readonly avatarShape: ProfileAvatarShape;
  readonly avatarDataUrl: string | null;
  readonly avatarMediaKind: 'image' | 'video' | null;
  readonly isPrivate: boolean;
  readonly visibility: ProfileVisibilitySettings;
}

const STORAGE_KEY = 'zavorth:desktop:user-profile:v1';

export const PROFILE_AVATAR_PRESETS: readonly {
  readonly id: ProfileAvatarPresetId;
  readonly label: string;
  readonly background: string;
  readonly pattern: string;
}[] = [
  {
    id: 'mesh-graphite',
    label: 'Obsidian',
    background: 'radial-gradient(circle at 28% 24%, #71717a 0%, #3f3f46 48%, #18181b 100%)',
    pattern: 'radial-gradient(rgba(255,255,255,0.16) 1px, transparent 1px)',
  },
  {
    id: 'rings-emerald',
    label: 'Emerald',
    background: 'radial-gradient(circle at 30% 20%, #6ee7b7 0%, #10b981 52%, #065f46 100%)',
    pattern: 'repeating-radial-gradient(circle at 50% 50%, rgba(255,255,255,0.12) 0 1px, transparent 1px 7px)',
  },
  {
    id: 'dots-cobalt',
    label: 'Cobalt',
    background: 'radial-gradient(circle at 28% 24%, #93c5fd 0%, #3b82f6 52%, #1d4ed8 100%)',
    pattern: 'radial-gradient(rgba(255,255,255,0.2) 1.2px, transparent 1.2px)',
  },
  {
    id: 'waves-sunset',
    label: 'Amber',
    background: 'linear-gradient(135deg, #fbbf24 0%, #f97316 52%, #e11d48 100%)',
    pattern: 'repeating-linear-gradient(45deg, rgba(255,255,255,0.12) 0 2px, transparent 2px 8px)',
  },
  {
    id: 'prism-violet',
    label: 'Violet',
    background: 'radial-gradient(circle at 30% 25%, #ddd6fe 0%, #8b5cf6 52%, #4c1d95 100%)',
    pattern: 'linear-gradient(135deg, rgba(255,255,255,0.16) 25%, transparent 25%, transparent 50%, rgba(255,255,255,0.16) 50%, rgba(255,255,255,0.16) 75%, transparent 75%)',
  },
];

export const PROFILE_AVATAR_SHAPES: readonly {
  readonly id: ProfileAvatarShape;
  readonly labelPt: string;
  readonly labelEn: string;
  readonly clipClass: string;
}[] = [
  { id: 'circle', labelPt: 'Círculo', labelEn: 'Circle', clipClass: 'rounded-full' },
  { id: 'squircle', labelPt: 'Squircle', labelEn: 'Squircle', clipClass: 'rounded-[28%]' },
  { id: 'hexagon', labelPt: 'Selo', labelEn: 'Badge', clipClass: 'rounded-2xl rotate-3' },
];

const DEFAULT_PROFILE: UserProfileState = {
  displayName: 'Zavorth Operator',
  handle: '@operator',
  bio: '',
  avatarPreset: 'mesh-graphite',
  avatarShape: 'circle',
  avatarDataUrl: null,
  avatarMediaKind: null,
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

  const presetRaw = typeof rec.avatarPreset === 'string' ? rec.avatarPreset : 'mesh-graphite';
  const validPreset = PROFILE_AVATAR_PRESETS.some((p) => p.id === presetRaw)
    ? (presetRaw as ProfileAvatarPresetId)
    : 'mesh-graphite';

  const shapeRaw = typeof rec.avatarShape === 'string' ? rec.avatarShape : 'circle';
  const validShape = PROFILE_AVATAR_SHAPES.some((s) => s.id === shapeRaw)
    ? (shapeRaw as ProfileAvatarShape)
    : 'circle';

  const rawUrl = typeof rec.avatarDataUrl === 'string' ? rec.avatarDataUrl : null;
  const isImage = rawUrl !== null && rawUrl.startsWith('data:image/');
  const isVideo = rawUrl !== null && rawUrl.startsWith('data:video/');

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
    avatarShape: validShape,
    avatarDataUrl: isImage || isVideo ? rawUrl : null,
    avatarMediaKind: isVideo ? 'video' : isImage ? 'image' : null,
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
      // Ignore storage quota errors.
    }
  }
  void fetchGatewayHttpJson<unknown>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(sanitized),
    timeoutMs: 3000,
  }).catch(() => {
    // Optional host sync.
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
    // Offline local-first degradation.
  }
}
