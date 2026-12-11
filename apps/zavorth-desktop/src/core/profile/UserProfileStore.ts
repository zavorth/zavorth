import { atom } from 'nanostores';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { rendererLogger } from '../logging/rendererLogger.js';

export type ProfileAvatarShape = 'circle' | 'rounded' | 'pill' | 'hex';
export type ProfileLayoutStyle = 'centered' | 'compact' | 'editorial';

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
  readonly avatarColor: string;
  readonly avatarShape: ProfileAvatarShape;
  readonly layoutStyle: ProfileLayoutStyle;
  readonly avatarDataUrl: string | null;
  readonly avatarMediaKind: 'image' | 'video' | null;
  readonly isPrivate: boolean;
  readonly visibility: ProfileVisibilitySettings;
}

const STORAGE_KEY = 'zavorth:desktop:user-profile:v2';

export const PROFILE_ACCENT_SWATCHES: readonly string[] = [
  '#3f3f46',
  '#2563eb',
  '#059669',
  '#7c3aed',
  '#d97706',
  '#dc2626',
  '#0891b2',
];

export const PROFILE_AVATAR_SHAPES: readonly {
  readonly id: ProfileAvatarShape;
  readonly labelKey: string;
  readonly className: string;
}[] = [
  { id: 'circle', labelKey: 'profile.shape.circle', className: 'rounded-full' },
  { id: 'rounded', labelKey: 'profile.shape.rounded', className: 'rounded-2xl' },
  { id: 'pill', labelKey: 'profile.shape.pill', className: 'rounded-[32%]' },
  { id: 'hex', labelKey: 'profile.shape.hex', className: 'rounded-xl' },
];

export const PROFILE_LAYOUT_STYLES: readonly {
  readonly id: ProfileLayoutStyle;
  readonly labelKey: string;
}[] = [
  { id: 'centered', labelKey: 'profile.layout.centered' },
  { id: 'compact', labelKey: 'profile.layout.compact' },
  { id: 'editorial', labelKey: 'profile.layout.editorial' },
];

const DEFAULT_PROFILE: UserProfileState = {
  displayName: 'Zavorth Operator',
  handle: '@operator',
  bio: '',
  avatarColor: '#3f3f46',
  avatarShape: 'circle',
  layoutStyle: 'centered',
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

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeProfile(raw: unknown): UserProfileState {
  if (!raw || typeof raw !== 'object') return DEFAULT_PROFILE;
  const rec = raw as Record<string, unknown>;
  const vis = (rec.visibility && typeof rec.visibility === 'object'
    ? (rec.visibility as Record<string, unknown>)
    : {}) as Record<string, unknown>;

  const colorRaw = typeof rec.avatarColor === 'string' ? rec.avatarColor.trim() : '';
  const validColor = HEX_COLOR_RE.test(colorRaw) ? colorRaw : DEFAULT_PROFILE.avatarColor;

  const shapeRaw = typeof rec.avatarShape === 'string' ? rec.avatarShape : 'circle';
  const validShape = PROFILE_AVATAR_SHAPES.some((s) => s.id === shapeRaw)
    ? (shapeRaw as ProfileAvatarShape)
    : 'circle';

  const layoutRaw = typeof rec.layoutStyle === 'string' ? rec.layoutStyle : 'centered';
  const validLayout = PROFILE_LAYOUT_STYLES.some((l) => l.id === layoutRaw)
    ? (layoutRaw as ProfileLayoutStyle)
    : 'centered';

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
    avatarColor: validColor,
    avatarShape: validShape,
    layoutStyle: validLayout,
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
    } catch (error) { rendererLogger.debug('Ignore storage quota errors.', error); }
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
        } catch (error) { rendererLogger.debug('Ignore storage quota errors.', error); }
      }
    }
  } catch (error) { rendererLogger.debug('Offline local-first degradation.', error); }
}
