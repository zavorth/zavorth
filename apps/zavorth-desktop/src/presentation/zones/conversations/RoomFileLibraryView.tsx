import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslator } from '@zavorth/ui';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import {
  IconCode,
  IconDownload,
  IconFile,
  IconFileText,
  IconFolder,
  IconPhoto,
  IconSearch,
  IconTrash,
  IconUpload,
} from '@tabler/icons-react';
import type { Message } from '@zavorth/gateway-client-core';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export type RoomFileCategory = 'all' | 'image' | 'document' | 'code';

export interface RoomLibraryFile {
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
  readonly sizeBytes?: number;
  readonly url?: string;
  readonly source: 'message' | 'upload';
  readonly createdAt: number;
}

export interface RoomFileLibraryViewProps {
  readonly channelId: string;
  readonly channelName: string;
  readonly messages: readonly Message[];
}

const STORAGE_PREFIX = 'zavorth.room.files.v1.';

function classifyFile(name: string, mimeType: string): Exclude<RoomFileCategory, 'all'> {
  const lower = `${name} ${mimeType}`.toLowerCase();
  if (lower.includes('image/') || /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(name)) return 'image';
  if (/\.(ts|tsx|js|jsx|py|rs|go|json|yaml|yml|sql|sh|css|html)$/i.test(name)) return 'code';
  return 'document';
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function loadPinnedFiles(channelId: string): readonly RoomLibraryFile[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${channelId}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RoomLibraryFile[]) : [];
  } catch {
    return [];
  }
}

function savePinnedFiles(channelId: string, files: readonly RoomLibraryFile[]): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${channelId}`, JSON.stringify(files));
  } catch (error) { rendererLogger.debug('Ignore quota errors', error); }
}

export const RoomFileLibraryView: React.FC<RoomFileLibraryViewProps> = ({
  channelId,
  channelName,
  messages,
}) => {
  const t = useTranslator();
  const locale = useLocale();

  const [pinnedFiles, setPinnedFiles] = useState<readonly RoomLibraryFile[]>(() =>
    loadPinnedFiles(channelId),
  );
  const [category, setCategory] = useState<RoomFileCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPinnedFiles(loadPinnedFiles(channelId));
    let cancelled = false;
    void fetchGatewayHttpJson<{ readonly files?: readonly RoomLibraryFile[] }>(
      `/api/rooms/${encodeURIComponent(channelId)}/files`,
    ).then((res) => {
      if (cancelled || !res.ok || !Array.isArray(res.data?.files)) return;
      if (res.data.files.length > 0) {
        setPinnedFiles(res.data.files);
        savePinnedFiles(channelId, res.data.files);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [channelId]);

  const messageFiles = useMemo((): readonly RoomLibraryFile[] => {
    const list: RoomLibraryFile[] = [];
    for (const msg of messages) {
      const rawAttachments = msg.metadata?.attachments;
      const attachments = Array.isArray(rawAttachments) ? rawAttachments : [];
      for (const att of attachments) {
        if (!att || typeof att !== 'object') continue;
        const record = att as Readonly<Record<string, unknown>>;
        const attId = typeof record.id === 'string' ? record.id : String(list.length);
        const attName = typeof record.name === 'string' && record.name.length > 0 ? record.name : 'attachment';
        const attMime = typeof record.mimeType === 'string' && record.mimeType.length > 0 ? record.mimeType : 'application/octet-stream';
        const attSize = typeof record.sizeBytes === 'number' ? record.sizeBytes : undefined;
        const attUrl = typeof record.url === 'string' ? record.url : undefined;
        list.push({
          id: `${msg.id}-${attId}`,
          name: attName,
          mimeType: attMime,
          sizeBytes: attSize,
          url: attUrl,
          source: 'message',
          createdAt: msg.createdAt,
        });
      }
    }
    return list;
  }, [messages]);

  const allFiles = useMemo(() => {
    return [...pinnedFiles, ...messageFiles].sort((a, b) => b.createdAt - a.createdAt);
  }, [pinnedFiles, messageFiles]);

  const visibleFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allFiles.filter((file) => {
      if (category !== 'all' && classifyFile(file.name, file.mimeType) !== category) return false;
      if (q && !file.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allFiles, category, searchQuery]);

  const handleUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files;
    if (!selected || selected.length === 0) return;
    const additions: RoomLibraryFile[] = [];
    for (let i = 0; i < selected.length; i += 1) {
      const file = selected[i];
      if (!file) continue;
      additions.push({
        id: `file-${Date.now().toString(36)}-${i}`,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        url: URL.createObjectURL(file),
        source: 'upload',
        createdAt: Date.now(),
      });
    }
    const next = [...additions, ...pinnedFiles];
    setPinnedFiles(next);
    const serializable = next.map((f) => ({ ...f, url: f.url?.startsWith('blob:') ? undefined : f.url }));
    savePinnedFiles(channelId, serializable);
    void fetchGatewayHttpJson(`/api/rooms/${encodeURIComponent(channelId)}/files`, {
      method: 'PUT',
      body: JSON.stringify({ files: serializable }),
    });
    event.target.value = '';
  };

  const handleRemovePinned = (id: string) => {
    const next = pinnedFiles.filter((f) => f.id !== id);
    setPinnedFiles(next);
    savePinnedFiles(channelId, next);
    void fetchGatewayHttpJson(`/api/rooms/${encodeURIComponent(channelId)}/files`, {
      method: 'PUT',
      body: JSON.stringify({ files: next }),
    });
  };

  return (
    <div data-testid="channel-files-view" className="flex flex-col gap-4 py-3 zv-animate-fade">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-[14px] font-semibold text-zv-primary">
            {t('rooms.files.title')} · #{channelName}
          </h2>
          <p className="m-0 mt-0.5 text-[12px] text-zv-muted">
            {t('rooms.files.subtitle')}
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          onChange={handleUpload}
          className="hidden"
        />
        <button
          type="button"
          data-testid="room-file-upload-btn"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-full bg-zv-primary px-3.5 py-1.5 text-[11.5px] font-medium text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
        >
          <IconUpload size={13} />
          <span>{t('rooms.files.addFile')}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5 text-[11px]">
          {(
            [
              { id: 'all', labelKey: 'rooms.files.filterAll' },
              { id: 'image', labelKey: 'rooms.files.filterImages' },
              { id: 'document', labelKey: 'rooms.files.filterDocuments' },
              { id: 'code', labelKey: 'rooms.files.filterCode' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                category === cat.id
                  ? 'bg-zv-canvas text-zv-primary shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              {t(cat.labelKey)}
            </button>
          ))}
        </div>

        <div className="relative">
          <IconSearch size={12} className="absolute left-2.5 top-2 text-zv-muted pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('rooms.files.searchPlaceholder')}
            className="h-7 w-48 rounded-lg border border-zv-line/70 bg-zv-surface/70 pl-7 pr-2 text-[11px] text-zv-primary outline-none"
          />
        </div>
      </div>

      {visibleFiles.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-zv-line/60 bg-zv-surface/35 px-6 py-12 text-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-zv-surface text-zv-muted">
            <IconFolder size={18} />
          </div>
          <span className="text-sm font-medium text-zv-primary">
            {t('rooms.files.emptyTitle')}
          </span>
          <span className="max-w-md text-xs leading-relaxed text-zv-secondary">
            {t('rooms.files.emptyBody')}
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {visibleFiles.map((file) => {
            const cat = classifyFile(file.name, file.mimeType);
            const FileIcon =
              cat === 'image' ? IconPhoto : cat === 'code' ? IconCode : cat === 'document' ? IconFileText : IconFile;
            return (
              <div
                key={file.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-zv-line/65 bg-zv-surface/55 px-3.5 py-2.5 hover:bg-zv-surface/90 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zv-canvas border border-zv-line/60 text-zv-secondary shrink-0">
                    <FileIcon size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-medium text-zv-primary">
                      {file.name}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[10.5px] text-zv-muted">
                      <span>{formatBytes(file.sizeBytes)}</span>
                      <span>•</span>
                      <span>
                        {new Date(file.createdAt).toLocaleDateString(locale)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {file.url && (
                    <a
                      href={file.url}
                      download={file.name}
                      className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors"
                      title={t('action.download')}
                    >
                      <IconDownload size={13} />
                    </a>
                  )}
                  {file.source === 'upload' && (
                    <button
                      type="button"
                      onClick={() => handleRemovePinned(file.id)}
                      className="p-1.5 rounded-lg text-zv-muted hover:text-zv-danger hover:bg-zv-danger-soft/40 transition-colors cursor-pointer"
                      title={t('action.dismiss')}
                    >
                      <IconTrash size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
