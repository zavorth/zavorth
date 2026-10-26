import React, { useState, useEffect, useMemo } from 'react';
import {
  IconPackage,
  IconSearch,
  IconFolder,
  IconFileText,
  IconCode,
  IconPalette,
  IconGlobe,
  IconTerminal,
  IconEye,
  IconX,
  IconDownload,
} from '@tabler/icons-react';

export interface SessionArtifactItem {
  id: string;
  filename?: string;
  fileName?: string;
  name?: string;
  path?: string;
  filePath?: string;
  sizeBytes?: number;
  size?: number;
  fileSize?: string;
  createdAt?: string | number;
  timestamp?: number;
  mimeType?: string;
  fileType?: string;
  previewContent?: string;
  content?: string;
  downloadUrl?: string;
  turnIndex?: number;
  checksum?: string;
}

export type ZavorthArtifactItem = SessionArtifactItem;

export interface ZavorthControlArtifactsDrawerProps {
  isOpen?: boolean;
  open?: boolean;
  onClose: () => void;
  artifacts?: SessionArtifactItem[];
  selectedArtifactId?: string | null;
  onSelectArtifact?: (artifactId: string) => void;
  onDownloadArtifact?: (artifact: SessionArtifactItem) => void;
  onDownload?: (artifact: SessionArtifactItem) => void;
  searchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
  onCopyPath?: (path: string) => void;
}

function resolveArtifactName(item: SessionArtifactItem): string {
  return item.filename || item.fileName || item.name || 'untitled-artifact';
}

function resolveArtifactPath(item: SessionArtifactItem): string {
  return item.path || item.filePath || '';
}

function resolveArtifactSize(item: SessionArtifactItem): string {
  if (item.fileSize) {
    return item.fileSize;
  }
  const bytes = typeof item.sizeBytes === 'number' ? item.sizeBytes : typeof item.size === 'number' ? item.size : null;
  if (bytes === null || bytes === undefined) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function resolveArtifactDate(item: SessionArtifactItem): string {
  const rawDate = item.createdAt ?? item.timestamp;
  if (!rawDate) {
    return 'Recently created';
  }
  if (typeof rawDate === 'number') {
    return new Date(rawDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const parsed = Date.parse(rawDate);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return String(rawDate);
}

function resolveArtifactMime(item: SessionArtifactItem): string {
  if (item.mimeType) return item.mimeType;
  if (item.fileType) return item.fileType;
  const name = resolveArtifactName(item).toLowerCase();
  if (name.endsWith('.ts') || name.endsWith('.tsx')) return 'text/typescript';
  if (name.endsWith('.js') || name.endsWith('.jsx')) return 'text/javascript';
  if (name.endsWith('.json')) return 'application/json';
  if (name.endsWith('.md')) return 'text/markdown';
  if (name.endsWith('.css')) return 'text/css';
  if (name.endsWith('.html')) return 'text/html';
  if (name.endsWith('.py')) return 'text/x-python';
  if (name.endsWith('.sh')) return 'text/x-shellscript';
  if (name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.svg')) return 'image';
  return 'text/plain';
}

function resolveArtifactIcon(name: string, mime: string): React.ComponentType<{ className?: string }> {
  const lower = name.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.js') || lower.endsWith('.jsx')) return IconCode;
  if (lower.endsWith('.json')) return IconFileText;
  if (lower.endsWith('.md') || lower.endsWith('.txt')) return IconFileText;
  if (lower.endsWith('.css') || lower.endsWith('.scss')) return IconPalette;
  if (lower.endsWith('.html')) return IconGlobe;
  if (lower.endsWith('.py')) return IconCode;
  if (lower.endsWith('.sh') || lower.endsWith('.bash')) return IconTerminal;
  if (mime.startsWith('image/')) return IconEye;
  if (lower.endsWith('.zip') || lower.endsWith('.tar') || lower.endsWith('.gz')) return IconPackage;
  return IconFileText;
}

export function ZavorthControlArtifactsDrawer({
  isOpen,
  open,
  onClose,
  artifacts = [],
  selectedArtifactId,
  onSelectArtifact,
  onDownloadArtifact,
  onDownload,
  searchQuery,
  onSearchQueryChange,
  onCopyPath,
}: ZavorthControlArtifactsDrawerProps) {
  const isVisible = Boolean(isOpen ?? open ?? false);
  const [internalSearch, setInternalSearch] = useState('');
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeSearch = searchQuery !== undefined ? searchQuery : internalSearch;
  const activeSelectedId = selectedArtifactId !== undefined ? selectedArtifactId : internalSelectedId;

  const handleSearchChange = (query: string) => {
    if (onSearchQueryChange) {
      onSearchQueryChange(query);
    } else {
      setInternalSearch(query);
    }
  };

  const handleSelectArtifact = (id: string) => {
    if (onSelectArtifact) {
      onSelectArtifact(id);
    } else {
      setInternalSelectedId(internalSelectedId === id ? null : id);
    }
  };

  const handleDownload = (artifact: SessionArtifactItem) => {
    if (onDownloadArtifact) {
      onDownloadArtifact(artifact);
      return;
    }
    if (onDownload) {
      onDownload(artifact);
      return;
    }
    if (typeof window === 'undefined') {
      return;
    }
    if (artifact.downloadUrl) {
      const anchor = document.createElement('a');
      anchor.href = artifact.downloadUrl;
      anchor.download = resolveArtifactName(artifact);
      anchor.click();
      return;
    }
    const content = artifact.previewContent ?? artifact.content;
    if (content) {
      const blob = new Blob([content], { type: resolveArtifactMime(artifact) });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = resolveArtifactName(artifact);
      anchor.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleCopyPath = (path: string, id: string) => {
    if (onCopyPath) {
      onCopyPath(path);
    } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(path).catch(() => {});
    }
    setCopiedId(id);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => setCopiedId(null), 2000);
    }
  };

  useEffect(() => {
    if (!isVisible || typeof window === 'undefined') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVisible, onClose]);

  const filteredArtifacts = useMemo(() => {
    const q = activeSearch.trim().toLowerCase();
    if (!q) return artifacts;
    return artifacts.filter((art) => {
      const name = resolveArtifactName(art).toLowerCase();
      const path = resolveArtifactPath(art).toLowerCase();
      const mime = resolveArtifactMime(art).toLowerCase();
      return name.includes(q) || path.includes(q) || mime.includes(q);
    });
  }, [artifacts, activeSearch]);

  const selectedArtifact = useMemo(() => {
    if (!activeSelectedId) return null;
    return artifacts.find((art) => art.id === activeSelectedId) || null;
  }, [artifacts, activeSelectedId]);

  if (!isVisible) {
    return null;
  }

  return (
    <div
      className="zv-artifacts-drawer-overlay bcc-artifacts-drawer-overlay"
      data-testid="zv-artifacts-drawer-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Session Artifacts"
    >
      <div
        className="zv-artifacts-drawer-backdrop"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="zv-artifacts-drawer bcc-artifacts-drawer" data-testid="zv-artifacts-drawer">
        <header className="zv-artifacts-drawer__header">
          <div className="zv-artifacts-drawer__title-group">
            <span className="zv-artifacts-drawer__icon">
              <IconPackage className="zv-artifacts-drawer__icon-svg" />
            </span>
            <h2 className="zv-artifacts-drawer__title">Session Artifacts</h2>
            <span className="zv-badge zv-badge--neutral">{artifacts.length}</span>
          </div>

          <button
            type="button"
            className="zv-btn zv-btn--ghost zv-btn--icon zv-artifacts-drawer__close-btn"
            onClick={onClose}
            aria-label="Close artifacts drawer"
          >
            <IconX size={14} />
          </button>
        </header>

        {/* IconSearch & Filter Bar */}
        <div className="zv-artifacts-drawer__search-bar">
          <span className="zv-artifacts-drawer__search-icon">
            <IconSearch className="zv-artifacts-drawer__search-icon-svg" />
          </span>
          <input
            type="text"
            className="zv-input zv-artifacts-drawer__search-input"
            placeholder="IconSearch artifacts by name or path..."
            value={activeSearch}
            onChange={(e) => handleSearchChange(e.target.value)}
            aria-label="Filter artifacts"
          />
          {activeSearch ? (
            <button
              type="button"
              className="zv-artifacts-drawer__clear-search"
              onClick={() => handleSearchChange('')}
              aria-label="Clear search"
            >
              <IconX size={13} />
            </button>
          ) : null}
        </div>

        {/* Content Area: Split List & Preview */}
        <div className="zv-artifacts-drawer__body">
          {artifacts.length === 0 ? (
            <div className="zv-artifacts-drawer__empty" data-testid="zv-artifacts-drawer-empty">
              <span className="zv-artifacts-drawer__empty-icon">
                <IconFolder className="zv-artifacts-drawer__empty-icon-svg" />
              </span>
              <p className="zv-artifacts-drawer__empty-title">No artifacts generated yet</p>
              <p className="zv-artifacts-drawer__empty-sub">Files and outputs created during this session will appear here.</p>
            </div>
          ) : filteredArtifacts.length === 0 ? (
            <div className="zv-artifacts-drawer__empty" data-testid="zv-artifacts-drawer-no-results">
              <span className="zv-artifacts-drawer__empty-icon">
                <IconSearch className="zv-artifacts-drawer__empty-icon-svg" />
              </span>
              <p className="zv-artifacts-drawer__empty-title">No matching artifacts</p>
              <p className="zv-artifacts-drawer__empty-sub">No files found matching &quot;{activeSearch}&quot;</p>
              <button
                type="button"
                className="zv-btn zv-btn--xs zv-btn--secondary"
                onClick={() => handleSearchChange('')}
              >
                Clear filter
              </button>
            </div>
          ) : (
            <div className="zv-artifacts-drawer__split-view">
              {/* Artifacts List */}
              <ul className="zv-artifacts-drawer__list" role="list">
                {filteredArtifacts.map((artifact) => {
                  const name = resolveArtifactName(artifact);
                  const path = resolveArtifactPath(artifact);
                  const sizeStr = resolveArtifactSize(artifact);
                  const dateStr = resolveArtifactDate(artifact);
                  const mime = resolveArtifactMime(artifact);
                  const icon = resolveArtifactIcon(name, mime);
                  const IconComp = icon;
                  const isSelected = activeSelectedId === artifact.id;

                  return (
                    <li
                      key={artifact.id}
                      className={`zv-artifacts-drawer__item ${isSelected ? 'zv-artifacts-drawer__item--selected' : ''}`}
                      role="listitem"
                      onClick={() => handleSelectArtifact(artifact.id)}
                    >
                      <div className="zv-artifacts-drawer__item-main">
                        <span className="zv-artifacts-drawer__item-icon">
                          <IconComp className="zv-artifacts-drawer__item-icon-svg" />
                        </span>
                        <div className="zv-artifacts-drawer__item-info">
                          <strong className="zv-artifacts-drawer__item-name" title={name}>
                            {name}
                          </strong>
                          {path ? (
                            <span className="zv-artifacts-drawer__item-path" title={path}>
                              {path}
                            </span>
                          ) : null}
                          <div className="zv-artifacts-drawer__item-meta">
                            <span className="zv-badge zv-badge--xs">{sizeStr}</span>
                            <span className="zv-artifacts-drawer__item-date">{dateStr}</span>
                          </div>
                        </div>
                      </div>

                      <div className="zv-artifacts-drawer__item-actions" onClick={(e) => e.stopPropagation()}>
                        {path ? (
                          <button
                            type="button"
                            className="zv-btn zv-btn--xs zv-btn--ghost"
                            onClick={() => handleCopyPath(path, artifact.id)}
                            title="IconCopy file path"
                            aria-label="IconCopy file path"
                          >
                            {copiedId === artifact.id ? 'Copied!' : 'IconCopy path'}
                          </button>
                        ) : null}

                        <button
                          type="button"
                          className="zv-btn zv-btn--xs zv-btn--secondary"
                          onClick={() => handleDownload(artifact)}
                          title="Download artifact"
                          aria-label={`Download ${name}`}
                        >
                          <IconDownload size={13} /> Download
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Instant Text / IconCode Preview Pane */}
              {selectedArtifact ? (
                <section
                  className="zv-artifacts-drawer__preview-pane"
                  data-testid="zv-artifacts-drawer-preview"
                  aria-label="Artifact Preview"
                >
                  <header className="zv-artifacts-drawer__preview-header">
                    <div className="zv-artifacts-drawer__preview-title-group">
                      <span className="zv-artifacts-drawer__preview-icon">
                        {(() => {
                          const PreviewComponent = resolveArtifactIcon(
                            resolveArtifactName(selectedArtifact),
                            resolveArtifactMime(selectedArtifact),
                          );
                          return PreviewComponent ? (
                            <PreviewComponent className="zv-artifacts-drawer__preview-icon-svg" />
                          ) : null;
                        })()}
                      </span>
                      <div>
                        <h3 className="zv-artifacts-drawer__preview-filename">
                          {resolveArtifactName(selectedArtifact)}
                        </h3>
                        {resolveArtifactPath(selectedArtifact) ? (
                          <span className="zv-artifacts-drawer__preview-path">
                            {resolveArtifactPath(selectedArtifact)}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="zv-artifacts-drawer__preview-actions">
                      <button
                        type="button"
                        className="zv-btn zv-btn--xs zv-btn--primary"
                        onClick={() => handleDownload(selectedArtifact)}
                      >
                        <IconDownload size={13} /> Download
                      </button>
                      <button
                        type="button"
                        className="zv-btn zv-btn--xs zv-btn--ghost"
                        onClick={() => handleSelectArtifact(selectedArtifact.id)}
                        aria-label="Close preview"
                      >
                        <IconX size={14} />
                      </button>
                    </div>
                  </header>

                  <div className="zv-artifacts-drawer__preview-body">
                    {selectedArtifact.previewContent || selectedArtifact.content ? (
                      <pre className="zv-artifacts-drawer__code-preview">
                        <code>{selectedArtifact.previewContent || selectedArtifact.content}</code>
                      </pre>
                    ) : (
                      <div className="zv-artifacts-drawer__preview-unavailable">
                        <IconFileText className="zv-artifacts-drawer__preview-icon" />
                        <p>Preview not available for this artifact type.</p>
                        <button
                          type="button"
                          className="zv-btn zv-btn--xs zv-btn--secondary"
                          onClick={() => handleDownload(selectedArtifact)}
                        >
                          Download to view file
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              ) : null}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
