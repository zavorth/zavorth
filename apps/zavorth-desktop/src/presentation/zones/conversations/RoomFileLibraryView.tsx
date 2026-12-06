import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocale } from '@zavorth/ui';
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
  } catch {
    // Ignore quota errors
  }
}

export const RoomFileLibraryView: React.FC<RoomFileLibraryViewProps> = ({
  channelId,
  channelName,
  messages,
}) => {
  const locale = useLocale();
  const isPt =
    locale.toLowerCase().startsWith('pt') ||
    (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('pt'));

  const [pinnedFiles, setPinnedFiles] = useState<readonly RoomLibraryFile[]>(() =>
    loadPinnedFiles(channelId),
  );
  const [category, setCategory] = useState<RoomFileCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPinnedFiles(loadPinnedFiles(channelId));
  }, [channelId]);

  const messageFiles = useMemo((): readonly RoomLibraryFile[] => {
    const list: RoomLibraryFile[] = [];
    for (const msg of messages) {
      const attachments = msg.attachments ?? [];
      for (const att of attachments) {
        list.push({
          id: `${msg.id}-${att.id}`,
          name: att.name || 'attachment',
          mimeType: att.mimeType || 'application/octet-stream',
          sizeBytes: att.sizeBytes,
          url: att.url,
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
    savePinnedFiles(
      channelId,
      next.map((f) => ({ ...f, url: f.url?.startsWith('blob:') ? undefined : f.url })),
    );
    event.target.value = '';
  };

  const handleRemovePinned = (id: string) => {
    const next = pinnedFiles.filter((f) => f.id !== id);
    setPinnedFiles(next);
    savePinnedFiles(channelId, next);
  };

  return (
    <div data-testid="channel-files-view" className="flex flex-col gap-4 py-3 zv-animate-fade">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-[14px] font-semibold text-zv-primary">
            {isPt ? `Biblioteca de arquivos · #${channelName}` : `File library · #${channelName}`}
          </h2>
          <p className="m-0 mt-0.5 text-[12px] text-zv-muted">
            {isPt
              ? 'Anexos compartilhados nas conversas e documentos fixados desta sala.'
              : 'Attachments shared across conversations and pinned documents in this room.'}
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
          <span>{isPt ? 'Adicionar arquivo' : 'Add file'}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5 text-[11px]">
          {(
            [
              { id: 'all', labelPt: 'Todos', labelEn: 'All' },
              { id: 'image', labelPt: 'Imagens', labelEn: 'Images' },
              { id: 'document', labelPt: 'Documentos', labelEn: 'Documents' },
              { id: 'code', labelPt: 'Código', labelEn: 'Code' },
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
              {isPt ? cat.labelPt : cat.labelEn}
            </button>
          ))}
        </div>

        <div className="relative">
          <IconSearch size={12} className="absolute left-2.5 top-2 text-zv-muted pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isPt ? 'Buscar arquivos...' : 'Search files...'}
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
            {isPt ? 'Nenhum arquivo encontrado' : 'No files found'}
          </span>
          <span className="max-w-md text-xs leading-relaxed text-zv-secondary">
            {isPt
              ? 'Envie anexos no chat ou adicione arquivos diretamente aqui para mantê-los organizados por categoria.'
              : 'Send attachments in chat or add files directly here to keep them organized by category.'}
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
                        {new Date(file.createdAt).toLocaleDateString(isPt ? 'pt-BR' : 'en-US')}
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
                      title={isPt ? 'Baixar' : 'Download'}
                    >
                      <IconDownload size={13} />
                    </a>
                  )}
                  {file.source === 'upload' && (
                    <button
                      type="button"
                      onClick={() => handleRemovePinned(file.id)}
                      className="p-1.5 rounded-lg text-zv-muted hover:text-zv-danger hover:bg-zv-danger-soft/40 transition-colors cursor-pointer"
                      title={isPt ? 'Remover' : 'Remove'}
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
