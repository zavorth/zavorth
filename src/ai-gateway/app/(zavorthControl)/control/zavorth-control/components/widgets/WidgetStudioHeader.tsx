'use client';

/**
 * WidgetStudioHeader — the unified canvas top bar and the multi-document
 * file bar of the Zavorth Studio surface, extracted verbatim from
 * ZavorthControlCanvasPanel (FASE 3), including the export download
 * helper. Client-pure presentation: data and callbacks arrive
 * exclusively via props; the panel owns ALL state.
 */
import {
  CheckIcon,
  CloseIcon,
  CodeIcon,
  CommentBubbleIcon,
  DiffIcon,
  ExpandIcon,
  EyeIcon,
  FileIcon,
  Layout1UpIcon,
  LayoutGridIcon,
  Layout3UpIcon,
  LightningIcon,
  MinimizeIcon,
  ShareLinkIcon,
  SlidersIcon,
  StudioBrandIcon,
  SubmitArrowIcon,
  DesktopIcon,
  TabletIcon,
  MobileIcon,
  VariantsIcon,
  TokensIcon,
  InspectorIcon,
  CritiqueIcon,
  ArtifactsIcon,
  LogsIcon,
  NodeMapIcon,
  ChevronDownIcon,
  CopyIcon,
  TerminalIcon,
  DownloadIcon,
  PanelRightIcon,
} from './canvasStudioIcons.js';
import type * as React from 'react';
import type {
  CanvasActiveDocument,
  CanvasDesignPin,
  CanvasTabKind,
  CanvasVariantItem,
  CanvasViewMode,
  CanvasWorkspaceSnapshot,
} from './canvasPanelTypes.js';
import type { CanvasDesignExportFormat } from './useCanvasDesignExport.js';

import { Download, Monitor, PanelRight, Share2, Smartphone, Tablet } from '@/shared/lib/icons';
import { Check } from '@/shared/lib/icons';
import type { SessionArtifactItem } from '../ZavorthControlArtifactsDrawer.js';
import type { CanvasLogItem } from './canvasPanelTypes.js';

export interface WidgetStudioHeaderProps {
  t: (key: string, fallback: string) => string;
  currentTab: CanvasTabKind;
  currentViewMode: CanvasViewMode;
  viewportDevice: 'desktop' | 'tablet' | 'mobile';
  setViewportDevice: (device: 'desktop' | 'tablet' | 'mobile') => void;
  activeSessionId: string | undefined;
  effectiveDesignMode: 'draft' | 'review' | 'publish';
  setLocalDesignMode: (mode: 'draft' | 'review' | 'publish') => void;
  onDesignModeChange?: (mode: 'draft' | 'review' | 'publish') => void;
  effectiveArtboardLayout: '1-up' | '3-up' | 'grid';
  setInternalArtboardLayout: (layout: '1-up' | '3-up' | 'grid') => void;
  onArtboardLayoutChange?: (layout: '1-up' | '3-up' | 'grid') => void;
  handleArtboardLayoutChange: (layout: '1-up' | '3-up' | 'grid') => void;
  isCommentModeActive: boolean;
  toggleCommentMode: () => void;
  isRightSidebarOpen: boolean;
  setIsRightSidebarOpen: (value: boolean | ((prev: boolean) => boolean)) => void;
  setIsTweaksOpen: (value: boolean | ((prev: boolean) => boolean)) => void;
  handleShareLink: () => void;
  handleTabSelect: (tab: CanvasTabKind) => void;
  handleToggleViewMode: (mode: CanvasViewMode) => void;
  snapshot: CanvasWorkspaceSnapshot | null | undefined;
  artifacts: SessionArtifactItem[];
  logs: CanvasLogItem[];
  localCode: string;
  localMarkdown: string;
  diffText: string | undefined;
  patchText: string | undefined;
  onExport?: (format: 'file' | 'diff' | 'markdown' | 'json') => void;
  /**
   * The design export chain: formats rendered by the server registry. The
   * list arrives via props (fetched by the panel), the menu state is the
   * panel's, and a failure is displayed verbatim - never swallowed.
   */
  designExportFormats: CanvasDesignExportFormat[];
  /**
   * The live connection state of the cloud hands, fetched by the panel.
   * The export menu marks the formats whose service is connected; the
   * connect flow itself lives in the chat's connection card.
   */
  designConnections: Array<{ service: string; connected: boolean }>;
  isExportMenuOpen: boolean;
  isDesignExporting: boolean;
  designExportError: string | null;
  onToggleExportMenu: () => void;
  onDesignExport: (format: string) => void;
  onClose?: () => void;
  activeDoc: CanvasActiveDocument | null | undefined;
  activeVariant: CanvasVariantItem | null | undefined;
  activeVariantId: string | null | undefined;
  effectivePins: CanvasDesignPin[];
}

export interface WidgetDocBarProps {
  documents: CanvasActiveDocument[];
  activeDoc: CanvasActiveDocument | null | undefined;
  isActiveDocDirty: boolean;
  handleSelectDocument: (docId: string) => void;
  handleCloseDoc: (docId: string, e: React.MouseEvent) => void;
  onCloseDocument?: (docId: string) => void;
}
function downloadCanvasExport(format: 'file' | 'diff' | 'markdown' | 'json', code: string, markdown: string, diff: string, snapshot: CanvasWorkspaceSnapshot | null | undefined): void {
  if (typeof document === 'undefined') return;
  const content = format === 'markdown' ? markdown : format === 'diff' ? diff : format === 'json' ? JSON.stringify(snapshot || {}, null, 2) : code;
  const extension = format === 'markdown' ? 'md' : format === 'diff' ? 'diff' : format === 'json' ? 'json' : 'txt';
  const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/plain' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `zavorth-canvas.${extension}`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function WidgetStudioHeader({
  t,
  currentTab,
  currentViewMode,
  viewportDevice,
  setViewportDevice,
  activeSessionId,
  effectiveDesignMode,
  setLocalDesignMode,
  onDesignModeChange,
  effectiveArtboardLayout,
  setInternalArtboardLayout,
  onArtboardLayoutChange,
  handleArtboardLayoutChange,
  isCommentModeActive,
  toggleCommentMode,
  isRightSidebarOpen,
  setIsRightSidebarOpen,
  setIsTweaksOpen,
  handleShareLink,
  handleTabSelect,
  handleToggleViewMode,
  snapshot,
  artifacts,
  logs,
  localCode,
  localMarkdown,
  diffText,
  patchText,
  onExport,
  designExportFormats,
  designConnections,
  isExportMenuOpen,
  isDesignExporting,
  designExportError,
  onToggleExportMenu,
  onDesignExport,
  onClose,
  activeDoc,
  activeVariant,
  activeVariantId,
  effectivePins,
}: WidgetStudioHeaderProps) {
  return (
      <header className="zv-canvas-header" data-testid="zv-canvas-header">
        {/* Left: Platform Brand + Screen/Project Title */}
        <div className="zv-canvas-header-left">
          <div className="zv-canvas-brand-mark">
            <StudioBrandIcon />
            <span className="zv-canvas-platform-name">Zavorth</span>
          </div>
          <span className="zv-canvas-crumb-sep">/</span>
          <h2 className="zv-canvas-title">
            {(currentTab === 'variants' && activeVariantId && activeVariant)
              ? activeVariant.label
              : (activeDoc?.title || activeDoc?.filename || t('studio.title', 'Interactive Canvas Workspace'))}
          </h2>
          <span className="zv-sr-only" data-testid="zv-view-mode-badge">{currentViewMode.toUpperCase()}</span>
          <div className="zv-canvas-design-mode-picker zv-sr-only" data-testid="zv-canvas-design-mode">
            {(['draft', 'review', 'publish'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`zv-badge zv-badge--interactive ${effectiveDesignMode === mode ? 'zv-badge--active' : 'zv-badge--quiet'}`}
                data-active-mode={effectiveDesignMode === mode ? 'true' : 'false'}
                onClick={() => {
                  setLocalDesignMode(mode);
                  onDesignModeChange?.(mode);
                }}
                title={`Design Mode: ${mode.toUpperCase()}`}
              >
                {mode.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {/* Center: Viewport Switcher [Monitor | Tablet | Smartphone] */}
        <div className="zv-canvas-header-center">
          <div className="zv-canvas-viewport-device-bar" role="toolbar" aria-label="Device Viewport Switcher">
            <button
              type="button"
              data-testid="zv-viewport-btn-desktop"
              className={`zv-viewport-btn ${viewportDevice === 'desktop' ? 'zv-viewport-btn--active' : ''}`}
              onClick={() => setViewportDevice('desktop')}
              aria-label={t('studio.viewport.desktop', 'Desktop 1440px')}
              title={t('studio.viewport.desktop', 'Desktop 1440px')}
            >
              <DesktopIcon size={14} />
              <span className="zv-viewport-label">Desktop (1440px)</span>
            </button>
            <button
              type="button"
              data-testid="zv-viewport-btn-tablet"
              className={`zv-viewport-btn ${viewportDevice === 'tablet' ? 'zv-viewport-btn--active' : ''}`}
              onClick={() => setViewportDevice('tablet')}
              aria-label={t('studio.viewport.tablet', 'Tablet 768px')}
              title={t('studio.viewport.tablet', 'Tablet 768px')}
            >
              <TabletIcon size={14} />
              <span className="zv-viewport-label">Tablet (768px)</span>
            </button>
            <button
              type="button"
              data-testid="zv-viewport-btn-mobile"
              className={`zv-viewport-btn ${viewportDevice === 'mobile' ? 'zv-viewport-btn--active' : ''}`}
              onClick={() => {
                setViewportDevice('mobile');
                setInternalArtboardLayout('1-up');
                onArtboardLayoutChange?.('1-up');
              }}
              aria-label={t('studio.viewport.mobile', 'Mobile 375px')}
              title={t('studio.viewport.mobile', 'Mobile 375px')}
            >
              <MobileIcon size={14} />
              <span className="zv-viewport-label">Mobile (375px)</span>
            </button>
          </div>

          <div className="zv-canvas-artboard-layout-picker" role="toolbar" aria-label="Artboard Layout Modes">
            <button
              type="button"
              className={`zv-artboard-layout-btn ${effectiveArtboardLayout === '1-up' ? 'zv-artboard-layout-btn--active' : ''}`}
              onClick={() => handleArtboardLayoutChange('1-up')}
              aria-label={t('studio.artboard.layout1up', 'Focus 1-Up')}
              title={t('studio.artboard.layout1up', 'Focus 1-Up')}
            >
              <Layout1UpIcon size={13} />
              <span>1-Up</span>
            </button>
            <button
              type="button"
              className={`zv-artboard-layout-btn ${effectiveArtboardLayout === '3-up' ? 'zv-artboard-layout-btn--active' : ''}`}
              onClick={() => handleArtboardLayoutChange('3-up')}
              aria-label={t('studio.artboard.layout3up', 'Comparative 3-Up')}
              title={t('studio.artboard.layout3up', 'Comparative 3-Up')}
            >
              <Layout3UpIcon size={13} />
              <span>3-Up</span>
            </button>
            <button
              type="button"
              className={`zv-artboard-layout-btn ${effectiveArtboardLayout === 'grid' ? 'zv-artboard-layout-btn--active' : ''}`}
              onClick={() => handleArtboardLayoutChange('grid')}
              aria-label={t('studio.artboard.layoutGrid', 'Gallery Grid')}
              title={t('studio.artboard.layoutGrid', 'Gallery Grid')}
            >
              <LayoutGridIcon size={13} />
              <span>Grid</span>
            </button>
          </div>

          {/* Accessible Nav Tabs (preserves tab contracts and full test coverage) */}
          <nav className={`zv-canvas-tabs ${currentTab === 'variants' ? 'zv-canvas-tabs--studio-nav' : ''}`} role="tablist" aria-label="Canvas Workspaces">
            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'editor'}
              aria-controls="zv-canvas-editor-panel"
              data-tab="editor"
              className={`zv-canvas-tab-btn ${currentTab === 'editor' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('editor')}
            >
              <span className="zv-canvas-tab-icon"><CodeIcon /></span>
              <span>{t('studio.tabs.editor', 'Code Editor')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'markdown'}
              aria-controls="zv-canvas-markdown-panel"
              data-tab="markdown"
              className={`zv-canvas-tab-btn ${currentTab === 'markdown' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('markdown')}
            >
              <span className="zv-canvas-tab-icon"><EyeIcon /></span>
              <span>{t('studio.tabs.markdown', 'Live Markdown')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'diff'}
              aria-controls="zv-canvas-diff-panel"
              data-tab="diff"
              className={`zv-canvas-tab-btn ${currentTab === 'diff' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('diff')}
            >
              <span className="zv-canvas-tab-icon"><DiffIcon /></span>
              <span>{t('studio.tabs.diff', 'Diff Viewer')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'nodemap'}
              aria-controls="zv-canvas-nodemap-panel"
              data-tab="nodemap"
              className={`zv-canvas-tab-btn ${currentTab === 'nodemap' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('nodemap')}
            >
              <span className="zv-canvas-tab-icon"><NodeMapIcon /></span>
              <span>{t('studio.tabs.nodemap', '2D Node Map')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'artifacts'}
              aria-controls="zv-canvas-artifacts-panel"
              data-tab="artifacts"
              className={`zv-canvas-tab-btn ${currentTab === 'artifacts' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('artifacts')}
            >
              <span className="zv-canvas-tab-icon"><ArtifactsIcon /></span>
              <span>{t('studio.tabs.artifacts', 'Artifacts')}</span>
              {artifacts.length > 0 ? (
                <span className="zv-badge zv-badge--xs">{artifacts.length}</span>
              ) : null}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'logs'}
              aria-controls="zv-canvas-logs-panel"
              data-tab="logs"
              className={`zv-canvas-tab-btn ${currentTab === 'logs' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('logs')}
            >
              <span className="zv-canvas-tab-icon"><LogsIcon /></span>
              <span>{t('studio.tabs.logs', 'Logs')}</span>
              {logs.length > 0 ? (
                <span className="zv-badge zv-badge--xs">{logs.length}</span>
              ) : null}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'variants'}
              aria-controls="zv-canvas-variants-panel"
              data-tab="variants"
              className={`zv-canvas-tab-btn ${currentTab === 'variants' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('variants')}
            >
              <span className="zv-canvas-tab-icon"><VariantsIcon /></span>
              <span>{t('studio.tabs.variants', 'Variants (3-Up)')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'tokens'}
              aria-controls="zv-canvas-tokens-panel"
              data-tab="tokens"
              className={`zv-canvas-tab-btn ${currentTab === 'tokens' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('tokens')}
            >
              <span className="zv-canvas-tab-icon"><TokensIcon /></span>
              <span>{t('studio.tabs.tokens', 'Design Tokens')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'inspector'}
              aria-controls="zv-canvas-inspector-panel"
              data-tab="inspector"
              className={`zv-canvas-tab-btn ${currentTab === 'inspector' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('inspector')}
            >
              <span className="zv-canvas-tab-icon"><InspectorIcon /></span>
              <span>{t('studio.tabs.inspector', 'Inspector')}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={currentTab === 'critique'}
              aria-controls="zv-canvas-critique-panel"
              data-tab="critique"
              className={`zv-canvas-tab-btn ${currentTab === 'critique' ? 'zv-canvas-tab-btn--active' : ''}`}
              onClick={() => handleTabSelect('critique')}
            >
              <span className="zv-canvas-tab-icon"><CritiqueIcon /></span>
              <span>{t('studio.tabs.critique', 'UI Critique')}</span>
            </button>
          </nav>
        </div>

        {/* Right: Actions, Share, Export, Sidebar Toggle */}
        <div className="zv-canvas-actions">
          <button
            type="button"
            className={`zv-btn zv-btn--xs ${isCommentModeActive ? 'zv-btn--active zv-btn--studio-comment-active' : 'zv-btn--ghost'} zv-btn--studio-comment`}
            onClick={toggleCommentMode}
            title={isCommentModeActive ? 'Exit Comments Mode (C)' : 'Enter Comments Mode (C)'}
            aria-label="Toggle In-Canvas Comment"
            aria-pressed={isCommentModeActive}
          >
            <CommentBubbleIcon size={13} />
            <span>Comments</span>
            {effectivePins.length > 0 && (
              <span className="zv-comment-count-badge">{effectivePins.length}</span>
            )}
          </button>
          <button
            type="button"
            className="zv-btn zv-btn--xs zv-btn--ghost zv-btn--studio-share"
            onClick={handleShareLink}
            title="Share Prototype Link"
            aria-label="Share Prototype Link"
          >
            <ShareLinkIcon size={13} />
            <span>Share Link</span>
          </button>
          <button
            type="button"
            className="zv-btn zv-btn--xs zv-btn--primary zv-btn--studio-export"
            onClick={onToggleExportMenu}
            title="Export"
            aria-haspopup="menu"
            aria-expanded={isExportMenuOpen}
            data-testid="zv-canvas-export-trigger"
          >
            <DownloadIcon size={13} />
            <span>Export</span>
          </button>
          {isExportMenuOpen && (
            <div
              className="zv-canvas-export-menu"
              role="menu"
              data-testid="zv-canvas-export-menu"
            >
              <button
                type="button"
                role="menuitem"
                className="zv-btn zv-btn--xs zv-btn--ghost"
                onClick={() => {
                  onExport?.('file');
                  if (!onExport) downloadCanvasExport('file', localCode, localMarkdown, diffText || patchText || '', snapshot);
                  onToggleExportMenu();
                }}
                title="Export the current file as plain text"
              >
                <DownloadIcon size={13} />
                <span>Current file (.txt)</span>
              </button>
              {designExportFormats.map((entry) => {
                // A cloud hand's format id IS its connection service id; the
                // quiet check marks the exports that land in the operator's
                // account. The connect flow lives in the chat's card.
                const isConnected =
                  designConnections.find((connection) => connection.service === entry.format)?.connected === true;
                return (
                  <button
                    key={entry.format}
                    type="button"
                    role="menuitem"
                    className="zv-btn zv-btn--xs zv-btn--ghost"
                    disabled={isDesignExporting}
                    title={isConnected ? `${entry.description} — connected` : entry.description}
                    onClick={() => {
                      onDesignExport(entry.format);
                    }}
                  >
                    <DownloadIcon size={13} />
                    <span>{entry.label}</span>
                    {isConnected ? (
                      <CheckIcon
                        size={13}
                        data-testid={`zv-canvas-export-connected-${entry.format}`}
                        aria-label="Connected"
                      />
                    ) : null}
                  </button>
                );
              })}
              {designExportError && (
                <p className="zv-canvas-export-menu-error" data-testid="zv-canvas-export-menu-error">
                  {designExportError}
                </p>
              )}
              {isDesignExporting && (
                <p className="zv-canvas-export-menu-status" data-testid="zv-canvas-export-menu-status">
                  Rendering…
                </p>
              )}
            </div>
          )}

          {/* Single Unified Studio Sidebar Toggle */}
          <button
            type="button"
            className={`zv-btn zv-btn--xs ${isRightSidebarOpen ? 'zv-btn--active-tweaks' : 'zv-btn--ghost'}`}
            onClick={() => {
              setIsRightSidebarOpen((prev) => !prev);
              setIsTweaksOpen((prev) => !prev);
            }}
            title={isRightSidebarOpen ? 'Close Studio Sidebar' : 'Open Studio Sidebar'}
            aria-label="Toggle Studio Sidebar"
            aria-expanded={isRightSidebarOpen}
            data-testid="zv-toggle-sidebar-button"
          >
            <PanelRightIcon size={13} />
            <span>{t('studio.drawers.studioTools', 'Studio Tools')}</span>
          </button>

          {/* View Mode Switcher — approved segmented pill triad
              [Code | Preview | Split View]: Code -> full editor pane,
              Preview -> real preview-only pane, Split View -> split panes.
              Variants 3-Up stays available as a secondary icon control. */}
          <div
            className="flex items-center p-0.5 rounded-full bg-[#1E1F23] border border-white/[0.06]"
            role="group"
            aria-label="Canvas View Modes"
            data-testid="zv-canvas-viewmode-pills"
          >
            <button
              type="button"
              data-testid="zv-canvas-viewmode-code"
              className={`px-3.5 py-1 rounded-full text-xs font-medium transition-all ${
                currentViewMode === 'full'
                  ? 'bg-[#121316] text-white shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
              onClick={() => handleToggleViewMode('full')}
              aria-label={t('studio.viewMode.code', 'Code')}
              title={t('studio.viewMode.code', 'Code')}
            >
              {t('studio.viewMode.code', 'Code')}
            </button>
            <button
              type="button"
              data-testid="zv-canvas-viewmode-preview"
              className={`px-3.5 py-1 rounded-full text-xs font-medium transition-all ${
                currentViewMode === 'collapsed'
                  ? 'bg-[#121316] text-white shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
              onClick={() => handleToggleViewMode('collapsed')}
              aria-label={t('studio.viewMode.preview', 'Preview')}
              title={t('studio.viewMode.preview', 'Preview')}
            >
              {t('studio.viewMode.preview', 'Preview')}
            </button>
            <button
              type="button"
              data-testid="zv-canvas-viewmode-split"
              className={`px-3.5 py-1 rounded-full text-xs font-medium transition-all ${
                currentViewMode === 'split'
                  ? 'bg-[#121316] text-white shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
              onClick={() => handleToggleViewMode('split')}
              aria-label={t('studio.viewMode.split', 'Split View')}
              title={t('studio.viewMode.split', 'Split View')}
            >
              {t('studio.viewMode.split', 'Split View')}
            </button>
            <button
              type="button"
              className={`zv-btn zv-btn--xs zv-btn--icon-only ${currentViewMode === 'variants-3up' ? 'zv-btn--active' : ''}`}
              onClick={() => handleToggleViewMode('variants-3up')}
              title="3-Up Comparative Variants View"
              aria-label="3-Up Comparative Variants View"
            >
              <Layout3UpIcon />
            </button>
          </div>

          {onClose ? (
            <button
              type="button"
              className="zv-btn zv-btn--xs zv-btn--ghost zv-canvas-close-btn"
              onClick={onClose}
              aria-label="Close Canvas Panel"
              title="Close Canvas Panel"
            >
              <CloseIcon />
            </button>
          ) : null}
        </div>
      </header>
  );
}

export function WidgetDocBar({
  documents,
  activeDoc,
  isActiveDocDirty,
  handleSelectDocument,
  handleCloseDoc,
  onCloseDocument,
}: WidgetDocBarProps) {
  return (
        <div className="zv-canvas-doc-bar" role="tablist" aria-label="Open Documents">
          {documents.map((doc) => {
            const isSelected = activeDoc?.id === doc.id;
            // The active tab reflects the LIVE dirty state (debounced buffer
            // vs the document's persisted baseline); other tabs keep their
            // declared flag. CanvasActiveDocument is merged, not retyped.
            const renderedDoc: CanvasActiveDocument = isSelected
              ? { ...doc, isDirty: doc.isDirty || isActiveDocDirty }
              : doc;
            return (
              <div
                key={doc.id}
                role="tab"
                aria-selected={isSelected}
                className={`zv-canvas-doc-tab ${isSelected ? 'zv-canvas-doc-tab--active' : ''}`}
                onClick={() => handleSelectDocument(doc.id)}
              >
                <span className="zv-canvas-doc-icon"><FileIcon /></span>
                <span className="zv-canvas-doc-title" title={doc.filePath || doc.title}>
                  {doc.title || doc.filename || 'untitled'}
                </span>
                {renderedDoc.isDirty ? <span className="zv-canvas-dirty-dot" title="Unsaved changes">●</span> : null}
                {onCloseDocument ? (
                  <button
                    type="button"
                    className="zv-canvas-doc-close-btn"
                    onClick={(e) => handleCloseDoc(doc.id, e)}
                    aria-label={`Close ${doc.title}`}
                  >
                    <CloseIcon />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
  );
}
