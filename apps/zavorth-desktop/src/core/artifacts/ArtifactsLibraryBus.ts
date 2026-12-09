import { atom } from 'nanostores';
import { fetchGatewayHttpJson, resolveGatewayHttpOrigin } from '@/core/gateway/gatewayHttpClient';
import { sessionsStore } from '@/core/session/SessionBus';

export type ArtifactCategory = 'image' | 'file' | 'link';
export type ArtifactsLibraryFilter = 'all' | ArtifactCategory | 'dashboards' | 'slides' | 'graph';

export const artifactsFilterStore = atom<ArtifactsLibraryFilter>('all');

export interface LibraryArtifactItem {
  readonly id: string;
  readonly title: string;
  readonly category: ArtifactCategory;
  readonly type: string;
  readonly sessionId: string;
  readonly contentUri: string;
  readonly previewUrl?: string;
  readonly summary?: string;
  readonly createdAt: string;
}

export interface ArtifactsLibraryState {
  readonly items: readonly LibraryArtifactItem[];
  readonly loading: boolean;
  readonly error: string | null;
}

export const $artifactsLibrary = atom<ArtifactsLibraryState>({
  items: [],
  loading: false,
  error: null,
});

interface RawArtifactDto {
  readonly id?: string;
  readonly sessionId?: string;
  readonly type?: string;
  readonly createdAt?: string;
  readonly title?: string;
  readonly contentUri?: string;
  readonly metadata?: {
    readonly summary?: string | null;
  };
}

interface RawArtifactsLibraryResponse {
  readonly ok?: boolean;
  readonly data?: readonly RawArtifactDto[];
}

function classifyArtifact(type: string, uri: string): ArtifactCategory {
  const lowerType = type.toLowerCase();
  const lowerUri = uri.toLowerCase();
  if (
    lowerType.includes('image') ||
    lowerUri.startsWith('data:image/') ||
    /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(lowerUri)
  ) {
    return 'image';
  }
  if (/^https?:\/\//i.test(uri)) {
    return 'link';
  }
  return 'file';
}

function buildPreviewUrl(category: ArtifactCategory, uri: string): string | undefined {
  if (category !== 'image' || !uri) return undefined;
  if (uri.startsWith('data:image/') || /^https?:\/\//i.test(uri)) {
    return uri;
  }
  return `${resolveGatewayHttpOrigin()}/api/web/file-asset?path=${encodeURIComponent(uri)}`;
}

function collectSessionAttachmentsAsArtifacts(): readonly LibraryArtifactItem[] {
  const results: LibraryArtifactItem[] = [];
  const sessions = sessionsStore.get();
  for (const session of sessions) {
    for (const msg of session.messages) {
      if (!msg.attachments?.length) continue;
      for (const att of msg.attachments) {
        const uri = att.url || att.dataUrl || att.filePath || '';
        const category: ArtifactCategory =
          att.kind === 'image' ? 'image' : /^https?:\/\//i.test(uri) ? 'link' : 'file';
        results.push({
          id: `att-${msg.id}-${att.id}`,
          title: att.name,
          category,
          type: att.mimeType || att.kind,
          sessionId: session.id,
          contentUri: uri,
          previewUrl: buildPreviewUrl(category, uri),
          summary: att.previewText,
          createdAt: new Date(msg.timestamp || Date.now()).toISOString(),
        });
      }
    }
  }
  return results;
}

export async function loadArtifactsLibrary(): Promise<void> {
  const prev = $artifactsLibrary.get();
  $artifactsLibrary.set({ ...prev, loading: true, error: null });

  const res = await fetchGatewayHttpJson<RawArtifactsLibraryResponse>('/api/artifacts/library');

  const byId = new Map<string, LibraryArtifactItem>();
  if (res.ok && Array.isArray(res.data?.data)) {
    for (const raw of res.data.data) {
      const id = String(raw.id ?? '').trim();
      if (!id) continue;
      const uri = String(raw.contentUri ?? '');
      const type = String(raw.type ?? 'artifact');
      const category = classifyArtifact(type, uri);
      byId.set(id, {
        id,
        title: String(raw.title ?? id),
        category,
        type,
        sessionId: String(raw.sessionId ?? ''),
        contentUri: uri,
        previewUrl: buildPreviewUrl(category, uri),
        summary: raw.metadata?.summary ?? undefined,
        createdAt: String(raw.createdAt ?? ''),
      });
    }
  }

  for (const localItem of collectSessionAttachmentsAsArtifacts()) {
    if (!byId.has(localItem.id)) {
      byId.set(localItem.id, localItem);
    }
  }

  const merged = Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  $artifactsLibrary.set({
    items: merged,
    loading: false,
    error: res.ok ? null : (res.error ?? 'Gateway unavailable'),
  });
}
