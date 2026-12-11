import type { ChatAttachment } from '@zavorth/ui';
import type { DesktopBridge } from '../bridge/DesktopBridge.js';
import type { IWorkspaceGatewayPort } from './IWorkspaceGatewayPort.js';
import { rendererLogger } from '../logging/rendererLogger.js';

const mediaSourceCache = new Map<string, Promise<string | null>>();

const SAFE_DATA_URL_PREFIXES = [
  'data:image/',
  'data:audio/',
  'data:video/',
  'data:application/pdf',
  'data:text/plain',
  'data:text/csv',
  'data:application/json',
] as const;

function isSafeDataUrl(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized.startsWith('data:')) return false;
  if (normalized.startsWith('data:image/svg+xml') && normalized.includes('<script')) {
    return false;
  }
  return SAFE_DATA_URL_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

function isSafeMediaUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  if (lower.startsWith('data:')) {
    return isSafeDataUrl(trimmed);
  }
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('blob:')
  ) {
    return true;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  return false;
}

function isSafeRelativeWorkspacePath(filePath: string): boolean {
  const trimmed = filePath.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('\\')) return false;
  if (/^[a-zA-Z]:/.test(trimmed)) return false;
  const segments = trimmed.split(/[/\\]+/);
  return !segments.some((segment) => segment === '..' || segment === '');
}

function buildCacheKey(attachment: ChatAttachment): string {
  return [
    attachment.artifactId ?? '',
    attachment.filePath ?? '',
    attachment.url ?? '',
    attachment.dataUrl ?? '',
    attachment.mimeType ?? '',
    attachment.id,
  ].join('|');
}

function buildDataOrBlobUrl(data: string, mimeType: string, encoding?: string): string {
  if (data.startsWith('data:') && isSafeDataUrl(data)) {
    return data;
  }

  const normalizedMime = mimeType.trim() || 'application/octet-stream';
  const normalizedEncoding = (encoding ?? '').trim().toLowerCase();

  if (normalizedEncoding === 'utf-8' || normalizedEncoding === 'utf8' || normalizedEncoding === 'text') {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && typeof Blob !== 'undefined') {
      return URL.createObjectURL(new Blob([data], { type: normalizedMime }));
    }
    return `data:${normalizedMime};charset=utf-8,${encodeURIComponent(data)}`;
  }

  return `data:${normalizedMime};base64,${data}`;
}

async function resolveMediaSourceUncached(
  attachment: ChatAttachment,
  port?: IWorkspaceGatewayPort | null,
  bridge?: DesktopBridge | null,
): Promise<string | null> {
  if (attachment.dataUrl && isSafeDataUrl(attachment.dataUrl)) {
    return attachment.dataUrl;
  }

  if (attachment.url && isSafeMediaUrl(attachment.url)) {
    return attachment.url;
  }

  if (attachment.artifactId && typeof port?.downloadArtifact === 'function') {
    const downloaded = await port.downloadArtifact(attachment.artifactId);
    if (downloaded) {
      if (downloaded.url && isSafeMediaUrl(downloaded.url)) {
        return downloaded.url;
      }
      if (downloaded.data) {
        return buildDataOrBlobUrl(
          downloaded.data,
          downloaded.mimeType || attachment.mimeType || 'application/octet-stream',
          downloaded.encoding,
        );
      }
    }
  }

  if (attachment.filePath && bridge?.isElectron && isSafeRelativeWorkspacePath(attachment.filePath)) {
    try {
      const fileResult = await bridge.readWorkspaceFile({ filePath: attachment.filePath });
      if (fileResult && typeof fileResult.content === 'string' && fileResult.content.length > 0) {
        return buildDataOrBlobUrl(
          fileResult.content,
          attachment.mimeType || 'application/octet-stream',
          'utf-8',
        );
      }
    } catch (error) {
      rendererLogger.warn(
        '[ArtifactMediaResolver] Failed to read workspace-relative media file:',
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  return null;
}

/**
 * Resolves a `ChatAttachment` into a safe renderable media URL (`data:`, `blob:`, `http(s):`, or relative path),
 * caching successful resolutions by attachment identity/source.
 */
export function resolveMediaSource(
  attachment: ChatAttachment,
  port?: IWorkspaceGatewayPort | null,
  bridge?: DesktopBridge | null,
): Promise<string | null> {
  const key = buildCacheKey(attachment);
  const cached = mediaSourceCache.get(key);
  if (cached) {
    return cached;
  }

  const pending = resolveMediaSourceUncached(attachment, port, bridge).then((resolved) => {
    if (!resolved) {
      mediaSourceCache.delete(key);
    }
    return resolved;
  });

  mediaSourceCache.set(key, pending);
  return pending;
}

/** Clears the cached media source resolutions (intended for tests or session teardown). */
export function clearMediaSourceCache(): void {
  mediaSourceCache.clear();
}
