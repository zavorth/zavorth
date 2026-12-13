import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useStore } from '@nanostores/react';
import {
  SlideDeckViewer,
  SwarmOverlayEngine,
  classifyElementRole,
  useTranslator,
  type SwarmAgentDescriptor,
} from '@zavorth/ui';
import swarmOverlayCss from '@zavorth/ui/motion/swarm/infrastructure/swarm-overlay.css?raw';
import {
  IconCode,
  IconFileText,
  IconEye,
  IconGitCompare,
  IconDeviceFloppy,
  IconDownload,
  IconCheck,
  IconPlus,
  IconX,
  IconShieldCheck,
  IconSparkles,
  IconSearch,
  IconCopy,
  IconLayoutSidebar,
  IconLayoutSidebarLeftCollapse,
  IconZoomIn,
  IconZoomOut,
  IconPin,
  IconPalette,
  IconDeviceDesktop,
  IconDeviceTablet,
  IconDeviceMobile,
  IconChevronDown,
  IconDotsVertical,
  IconNetwork,
  IconTerminal2,
  IconMessagePlus,
} from '@tabler/icons-react';
import { MarginaliaGutter } from './marginalia/MarginaliaGutter';
import { GhostCursorOverlay } from './GhostCursorOverlay';
import { ZavorthGhostCursor } from './ZavorthGhostCursor';
import {
  $activeDocumentHtml,
  $marginaliaNotes,
  registerStudioDocumentUpdater,
} from '@/core/studio/marginalia/studioMarginaliaStore';

import {
  $studioOpenTabs,
  $studioActiveTabId,
  $studioViewMode,
  $studioViewport,
  $studioArtboardLayout,
  $studioA11yScore,
  $studioCritiqueFindings,
  $studioPins,
  $studioSelectedPinId,
  $studioLogs,
  $studioLogFilter,
  $studioLogSearch,
  $studioSpatialNodes,
  $studioTokens,
  $studioLastEditNotice,
  $studioScale,
  $studioIsFileTreeOpen,
  $studioGhostStreamer,
  $studioCanvasGhostCursor,
  selectStudioTab,
  closeStudioTab,
  updateStudioContent,
  saveStudioTab,
  rollbackStudioTab,
  applyDirectEdit,
  autoFixA11yAudit,
  addStudioPin,
  resolveStudioPin,
  deleteStudioPin,
  clearStudioLogs,
  updateSpatialNodePosition,
  createNewStudioFile,
  exportStudioDesign,
  setStudioScale,
  setStudioViewport,
  setStudioArtboardLayout,
  toggleStudioFileTree,
  openFileInStudio,
  type StudioViewMode,
  type StudioViewportDevice,
  type StudioArtboardLayout,
} from '../../../core/studio/StudioStore';

import { FileTypeIcon } from '../workspace/FileTypeIcon';
import { StudioLivingCanvasBackground } from './StudioLivingCanvasBackground';

import { StudioPdfViewer } from './viewers/StudioPdfViewer';
import { StudioMarkdownViewer } from './viewers/StudioMarkdownViewer';
import { StudioSpreadsheetViewer } from './viewers/StudioSpreadsheetViewer';
import { StudioOfficeViewer } from './viewers/StudioOfficeViewer';
import { StudioEpubViewer } from './viewers/StudioEpubViewer';
import {
  buildAmbientFingerprint,
  registerAmbientSurfaceProvider,
  updateAmbientSurfaceIndicator,
} from '@/core/workspace/ambientPanelContext';
import { StudioCodeViewer } from './viewers/StudioCodeViewer';
import { StudioMediaViewer } from './viewers/StudioMediaViewer';
import { StudioJsonViewer } from './viewers/StudioJsonViewer';
import { StudioBinaryViewer } from './viewers/StudioBinaryViewer';
import { StudioDiffViewer } from './viewers/StudioDiffViewer';
import {
  parseSlideDeckDocument,
  updateSlideDeckElementJson,
} from '@/core/studio/slideDeckParser';

import { StudioCritiqueTab } from './tabs/StudioCritiqueTab';
import { StudioDesignPinsOverlay } from './tabs/StudioDesignPinsOverlay';
import { StudioTokensTab } from './tabs/StudioTokensTab';
import { StudioVariantsTab } from './tabs/StudioVariantsTab';
import { StudioNodeMapTab } from './tabs/StudioNodeMapTab';
import { StudioLogsTab } from './tabs/StudioLogsTab';
import { GatewayCanvasStudioView } from './GatewayCanvasStudioView';

function buildWysiwygScript(): string {
  return `<script>
(() => {
  if (window.__zvWysiwygInitialized) return;
  window.__zvWysiwygInitialized = true;

  function buildSelector(el) {
    if (!el || el === document.body) return 'body';
    if (el.id) return '#' + el.id;
    const tag = el.tagName.toLowerCase();
    const parent = el.parentElement;
    if (!parent) return tag;
    const siblings = Array.from(parent.children).filter(c => c.tagName.toLowerCase() === tag);
    if (siblings.length <= 1) return buildSelector(parent) + ' > ' + tag;
    const index = siblings.indexOf(el) + 1;
    return buildSelector(parent) + ' > ' + tag + ':nth-of-type(' + index + ')';
  }

  function startInlineEdit(target) {
    const textTags = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'button', 'a', 'label', 'li'];
    const el = target.closest(textTags.join(','));
    if (!el || el.isContentEditable) return;

    const originalText = (el.innerText || el.textContent || '').trim();
    const prevOutline = el.style.outline;
    const prevOutlineOffset = el.style.outlineOffset;
    const prevBorderRadius = el.style.borderRadius;

    el.contentEditable = 'true';
    el.focus();
    el.style.outline = '2px solid #6366f1';
    el.style.outlineOffset = '2px';
    el.style.borderRadius = '4px';

    function finish() {
      el.contentEditable = 'false';
      el.style.outline = prevOutline;
      el.style.outlineOffset = prevOutlineOffset;
      el.style.borderRadius = prevBorderRadius;

      cleanup();
      const updatedText = (el.innerText || el.textContent || '').trim();
      if (updatedText && updatedText !== originalText) {
        const payload = {
          type: 'zavorth:design:direct-edit',
          selector: buildSelector(el),
          newText: updatedText,
          previousText: originalText,
        };
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(payload, '*');
        }
      }
    }

    function onKey(e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        finish();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        el.innerText = originalText;
        finish();
      }
    }

    function cleanup() {
      el.removeEventListener('keydown', onKey);
      el.removeEventListener('blur', finish);
    }

    el.addEventListener('keydown', onKey);
    el.addEventListener('blur', finish, { once: true });
  }

  document.addEventListener('dblclick', (e) => {
    if (e.target) startInlineEdit(e.target);
  }, true);
})();
</script>`;
}

export const ZavorthStudioPane: React.FC = () => {
  const t = useTranslator();
  const tabs = useStore($studioOpenTabs);
  const activeTabId = useStore($studioActiveTabId);
  const marginaliaNotes = useStore($marginaliaNotes);
  const ghostStreamer = useStore($studioGhostStreamer);
  const canvasGhostCursor = useStore($studioCanvasGhostCursor);
  const viewMode = useStore($studioViewMode);
  const viewport = useStore($studioViewport);
  const artboardLayout = useStore($studioArtboardLayout);
  const a11yScore = useStore($studioA11yScore);
  const critiqueFindings = useStore($studioCritiqueFindings);
  const pins = useStore($studioPins);
  const selectedPinId = useStore($studioSelectedPinId);
  const logs = useStore($studioLogs);
  const logFilter = useStore($studioLogFilter);
  const logSearch = useStore($studioLogSearch);
  const spatialNodes = useStore($studioSpatialNodes);
  const tokens = useStore($studioTokens);
  const lastEditNotice = useStore($studioLastEditNotice);
  const scale = useStore($studioScale);
  const isFileTreeOpen = useStore($studioIsFileTreeOpen);

  const [canvasPointer, setCanvasPointer] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isCanvasPointerActive, setIsCanvasPointerActive] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState<boolean>(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState<boolean>(false);
  const [isDeviceMenuOpen, setIsDeviceMenuOpen] = useState<boolean>(false);
  const [fileFilter, setFileFilter] = useState<string>('');

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const swarmEngineRef = useRef<SwarmOverlayEngine | null>(null);
  const swarmDetachRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      swarmDetachRef.current?.();
      swarmEngineRef.current?.destroy();
      swarmEngineRef.current = null;
    };
  }, []);

  const handleStudioIframeLoad = () => {
    swarmDetachRef.current?.();
    swarmEngineRef.current?.destroy();
    swarmEngineRef.current = null;

    const doc = iframeRef.current?.contentDocument;
    if (!doc || !doc.body) return;

    if (!doc.head.querySelector('style[data-zv-swarm-style]')) {
      const styleEl = doc.createElement('style');
      styleEl.setAttribute('data-zv-swarm-style', 'true');
      styleEl.textContent = swarmOverlayCss;
      doc.head.appendChild(styleEl);
    }

    if (getComputedStyle(doc.body).position === 'static') {
      doc.body.style.position = 'relative';
    }

    const swarmColors = {
      layout: 'var(--zv-alias-info-solid, #3b82f6)',
      copy: 'var(--zv-alias-accent-solid, #ec4899)',
      ui: 'var(--zv-alias-success-solid, #10b981)',
      visual: 'var(--zv-alias-warning-solid, #f59e0b)',
    } as const;
    const agents: readonly SwarmAgentDescriptor[] = [
      { id: 'studio-layout', name: 'Layout', role: 'grid', color: swarmColors.layout, categories: ['layout'] },
      { id: 'studio-type', name: 'Type', role: 'copy', color: swarmColors.copy, categories: ['copy'] },
      { id: 'studio-ui', name: 'UI Kit', role: 'ui', color: swarmColors.ui, categories: ['ui'] },
      { id: 'studio-visual', name: 'Visuals', role: 'visual', color: swarmColors.visual, categories: ['visual', 'code'] },
    ];

    const engine = new SwarmOverlayEngine(doc.body, { agents });
    swarmEngineRef.current = engine;
    swarmDetachRef.current = engine.attachMutationObserver(doc.body);

    const atomicTargets = SwarmOverlayEngine.discoverAtomicVisualTargets(doc.body, 14);

    for (const target of atomicTargets) {
      const category = classifyElementRole(target.tagName);
      const label = target.dataset.swarmLabel || target.tagName.toLowerCase();
      engine.enqueue({
        category,
        actionLabel: label,
        execute: (agent, eng) =>
          category === 'copy'
            ? eng.animateTextSweep(agent, target, label)
            : eng.animateDragToDraw(agent, target, label),
      });
    }
  };
  const exportRef = useRef<HTMLDivElement | null>(null);
  const toolsRef = useRef<HTMLDivElement | null>(null);
  const deviceRef = useRef<HTMLDivElement | null>(null);

  const activeTab = useMemo(() => {
    return tabs.find((tab) => tab.id === activeTabId) || tabs[0];
  }, [tabs, activeTabId]);

  useEffect(() => {
    if (!activeTab) {
      updateAmbientSurfaceIndicator(null);
      return;
    }
    const tabTitle = activeTab.name || activeTab.path?.split(/[\\/]/).pop() || 'Untitled';
    updateAmbientSurfaceIndicator({
      surfaceKind: 'studio',
      title: tabTitle,
      uri: activeTab.path,
    });
    return registerAmbientSurfaceProvider('studio', () => {
      const fullText = activeTab.content || '';
      const excerpt = fullText.slice(0, 1200);
      return {
        surfaceKind: 'studio',
        title: tabTitle,
        uri: activeTab.path,
        excerpt,
        fullText,
        fingerprint: buildAmbientFingerprint({
          surfaceKind: 'studio',
          title: tabTitle,
          uri: activeTab.path,
          excerpt,
        }),
      };
    });
  }, [activeTab]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setIsToolsMenuOpen(false);
      }
      if (deviceRef.current && !deviceRef.current.contains(e.target as Node)) {
        setIsDeviceMenuOpen(false);
      }
    };
    if (isExportMenuOpen || isToolsMenuOpen || isDeviceMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isExportMenuOpen, isToolsMenuOpen, isDeviceMenuOpen]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'zavorth:design:direct-edit') {
        const { previousText, newText } = event.data as { previousText?: string; newText?: string };
        if (typeof previousText === 'string' && typeof newText === 'string') {
          if (activeTab) {
            applyDirectEdit(activeTab.id, previousText, newText);
          }
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [activeTab?.id]);

  useEffect(() => {
    if (!activeTab) {
      $activeDocumentHtml.set('');
      registerStudioDocumentUpdater(null);
      return;
    }
    $activeDocumentHtml.set(activeTab.content);
    registerStudioDocumentUpdater((newHtml) => {
      updateStudioContent(activeTab.id, newHtml);
    });
    return () => registerStudioDocumentUpdater(null);
  }, [activeTab?.id, activeTab?.content]);

  const iframeSrcDoc = useMemo(() => {
    if (!activeTab || (activeTab.language !== 'html' && activeTab.language !== 'svg')) {
      return `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:24px;color:#94a3b8;background:#090a0f;"><h3>${t('studio.previewNonVisualTitle')}</h3><p>${t('studio.previewNonVisualBody')}</p></body></html>`;
    }
    const wysiwygScript = buildWysiwygScript();
    if (activeTab.content.includes('</body>')) {
      return activeTab.content.replace('</body>', `${wysiwygScript}</body>`);
    }
    return `${activeTab.content}${wysiwygScript}`;
  }, [activeTab?.content, activeTab?.language, t]);

  const handleCopyCode = () => {
    if (!activeTab) return;
    navigator.clipboard.writeText(activeTab.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const filteredWorkspaceFiles = useMemo(() => {
    const entries = tabs.map((tabItem) => ({
      name: tabItem.name,
      path: tabItem.path,
      extension: tabItem.name.split('.').pop() || '',
      language: tabItem.language,
    }));
    if (!fileFilter.trim()) return entries;
    const lower = fileFilter.toLowerCase();
    return entries.filter((f) => f.name.toLowerCase().includes(lower));
  }, [tabs, fileFilter]);

  if (!activeTab) {
    return <GatewayCanvasStudioView />;
  }

  return (
    <div data-testid="zavorth-studio-pane" className="flex-1 flex flex-col h-full bg-zv-canvas overflow-hidden select-none text-[12px]">
      {/* 1. BROWSER-STYLE TAB BAR */}
      <div
        data-testid="studio-browser-tabs"
        className="h-10 bg-zv-sunken/50 border-b border-zv-line flex items-center px-2 overflow-x-auto scrollbar-none gap-1 shrink-0"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab.id;
          const displayName = tab.name || tab.path?.split(/[\\/]/).pop() || 'Untitled';
          return (
            <div
              key={tab.id}
              data-testid={`studio-tab-${displayName}`}
              onClick={() => selectStudioTab(tab.id)}
              className={`group h-7 inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-[12px] leading-none cursor-pointer transition-colors shrink-0 border ${
                isActive
                  ? 'bg-zv-raised text-zv-primary font-medium border-zv-line shadow-xs'
                  : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover/60 hover:text-zv-primary'
              }`}
            >
              <span className="inline-flex items-center justify-center shrink-0">
                <FileTypeIcon fileName={displayName} extension={tab.language} size={13} />
              </span>
              <span className="truncate max-w-[160px] leading-none">{displayName}</span>
              {tab.isDirty && (
                <span
                  className="size-1.5 rounded-full bg-zv-muted shrink-0"
                  title={t('files.unsavedChanges')}
                />
              )}
              {tabs.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeStudioTab(tab.id);
                  }}
                  className={`size-4 inline-flex items-center justify-center rounded-full hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-opacity cursor-pointer ${
                    isActive ? 'opacity-70 hover:opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                  title={t('workspace.files.closeTab')}
                >
                  <IconX size={11} />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          data-testid="studio-new-tab-btn"
          onClick={() => createNewStudioFile('untitled.md', 'markdown')}
          className="size-7 rounded-full flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer shrink-0 ml-0.5"
          title={t('studio.newFile')}
        >
          <IconPlus size={14} />
        </button>
      </div>

      {/* 2. MINIMALIST CLAUDE-ARTIFACT ACTION BAR */}
      <header className="h-10 px-3.5 bg-zv-canvas border-b border-zv-line flex items-center justify-between gap-2 shrink-0 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-medium text-[13px] text-zv-primary truncate">
            {activeTab.name}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Minimalist Monochrome Mode Switcher */}
          <div className="flex items-center p-0.5 rounded-lg bg-zv-sunken border border-zv-line text-[11px]">
            {activeTab.fileType === 'html' && (
              <button
                type="button"
                data-testid="studio-mode-canvas"
                onClick={() => $studioViewMode.set('canvas')}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'canvas' || viewMode === 'pins'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('team.preview')}
              </button>
            )}

            {activeTab.fileType === 'markdown' && (
              <button
                type="button"
                data-testid="studio-mode-document"
                onClick={() => $studioViewMode.set('document')}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'document'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('team.preview')}
              </button>
            )}

            {activeTab.fileType === 'pdf' && (
              <button
                type="button"
                data-testid="studio-mode-pdf"
                onClick={() => $studioViewMode.set('pdf')}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'pdf'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('onboarding.steps.provider.capPdf')}
              </button>
            )}

            {(activeTab.fileType === 'media' || activeTab.fileType === 'svg') && (
              <button
                type="button"
                data-testid="studio-mode-media"
                onClick={() => $studioViewMode.set('media')}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'media'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('team.preview')}
              </button>
            )}

            {activeTab.fileType === 'json' && (
              <button
                type="button"
                data-testid="studio-mode-json"
                onClick={() => $studioViewMode.set('json')}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'json'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('chat.embed.tableCopyJson')}
              </button>
            )}

            {activeTab.fileType === 'office' && (
              <button
                type="button"
                data-testid="studio-mode-office"
                onClick={() => $studioViewMode.set('office')}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'office'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                Slides / Doc
              </button>
            )}

            {activeTab.fileType === 'spreadsheet' && (
              <button
                type="button"
                data-testid="studio-mode-spreadsheet"
                onClick={() => $studioViewMode.set('spreadsheet')}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'spreadsheet'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                Sheet
              </button>
            )}

            {activeTab.fileType === 'epub' && (
              <button
                type="button"
                data-testid="studio-mode-epub"
                onClick={() => $studioViewMode.set('epub')}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'epub'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                EPUB
              </button>
            )}

            {activeTab.fileType === 'binary' && (
              <button
                type="button"
                data-testid="studio-mode-binary"
                onClick={() => $studioViewMode.set('binary')}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'binary'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('conversations.ui.hex')}
              </button>
            )}

            {activeTab.fileType !== 'binary' && (
              <button
                type="button"
                data-testid="studio-mode-code"
                onClick={() => $studioViewMode.set('code')}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'code'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('team.code')}
              </button>
            )}

            {(activeTab.isDirty || viewMode === 'diff') && (
              <button
                type="button"
                data-testid="studio-mode-diff"
                onClick={() => $studioViewMode.set('diff')}
                className={`px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'diff'
                    ? 'bg-zv-raised text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('studio.modeDiff')}
              </button>
            )}
          </div>

          {/* Unified Device Viewport Dropdown (only in Canvas/Preview mode) */}
          {(viewMode === 'canvas' || viewMode === 'pins') && (
            <div className="relative" ref={deviceRef}>
              <button
                type="button"
                data-testid="studio-device-dropdown-btn"
                onClick={() => setIsDeviceMenuOpen((prev) => !prev)}
                className="h-7 px-2.5 rounded-lg bg-zv-sunken border border-zv-line flex items-center gap-1.5 text-[11px] text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                {viewport === 'desktop' ? (
                  <IconDeviceDesktop size={13} className="text-zv-muted" />
                ) : viewport === 'ipad-air' ? (
                  <IconDeviceTablet size={13} className="text-zv-muted" />
                ) : (
                  <IconDeviceMobile size={13} className="text-zv-muted" />
                )}
                <span className="font-medium">
                  {viewport === 'desktop'
                    ? 'Desktop'
                    : viewport === 'ipad-air'
                      ? 'iPad Air'
                      : viewport === 'iphone-17-pro'
                        ? 'iPhone 17 Pro'
                        : 'Galaxy S26 Ultra'}
                </span>
                <IconChevronDown size={11} className="text-zv-muted" />
              </button>

              {isDeviceMenuOpen && (
                <div className="absolute right-0 top-8 z-50 flex w-52 flex-col rounded-xl border border-zv-line bg-zv-raised p-1 text-[11.5px] shadow-zv-lg backdrop-blur-xl">
                  {(
                    [
                      { id: 'desktop', label: 'Desktop', size: 'Responsive', icon: 'desktop' },
                      { id: 'ipad-air', label: 'iPad Air', size: '820x1180', icon: 'tablet' },
                      { id: 'iphone-17-pro', label: 'iPhone 17 Pro', size: '393x852', icon: 'mobile' },
                      { id: 'galaxy-s26-ultra', label: 'Galaxy S26 Ultra', size: '412x915', icon: 'mobile' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`studio-viewport-${item.id}`}
                      onClick={() => {
                        setStudioViewport(item.id);
                        setIsDeviceMenuOpen(false);
                      }}
                      className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                        viewport === item.id
                          ? 'bg-zv-hover text-zv-primary font-medium'
                          : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        {item.icon === 'desktop' ? (
                          <IconDeviceDesktop size={13} className="text-zv-muted" />
                        ) : item.icon === 'tablet' ? (
                          <IconDeviceTablet size={13} className="text-zv-muted" />
                        ) : (
                          <IconDeviceMobile size={13} className="text-zv-muted" />
                        )}
                        <span>{item.label}</span>
                      </span>
                      <span className="font-mono text-[9.5px] text-zv-muted">{item.size}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Overflow Menu (...) for all advanced Studio tools, Files, Save, Export, Marginalia */}
          <div className="relative" ref={toolsRef}>
            <button
              type="button"
              data-testid="studio-more-menu-btn"
              onClick={() => setIsToolsMenuOpen((prev) => !prev)}
              className={`size-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                isToolsMenuOpen
                  ? 'bg-zv-raised text-zv-primary border border-zv-line'
                  : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
              }`}
              title="Studio Options"
            >
              <IconDotsVertical size={14} />
            </button>

            {isToolsMenuOpen && (
              <div className="absolute right-0 top-8 z-50 flex w-56 flex-col rounded-xl border border-zv-line bg-zv-raised p-1.5 text-[11.5px] shadow-zv-lg backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100">
                <button
                  type="button"
                  onClick={() => {
                    toggleStudioFileTree();
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  {isFileTreeOpen ? <IconLayoutSidebarLeftCollapse size={13} className="text-zv-muted" /> : <IconLayoutSidebar size={13} className="text-zv-muted" />}
                  <span>{isFileTreeOpen ? 'Hide Files' : 'Workspace Files'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleCopyCode();
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  {copied ? <IconCheck size={13} className="text-zv-muted" /> : <IconCopy size={13} className="text-zv-muted" />}
                  <span>{t('studio.copyCode')}</span>
                </button>
                <button
                  type="button"
                  disabled={!activeTab.isDirty}
                  onClick={() => {
                    saveStudioTab(activeTab.id).catch(() => undefined);
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover disabled:opacity-40 cursor-pointer"
                >
                  <IconDeviceFloppy size={13} className="text-zv-muted" />
                  <span>{t('files.saveFile')}</span>
                </button>

                <div className="my-1 border-t border-zv-line" />

                <button
                  type="button"
                  data-testid="studio-mode-critique"
                  onClick={() => {
                    $studioViewMode.set('critique');
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <IconShieldCheck size={13} className="text-zv-muted" />
                    <span>{t('studio.tab.wcag')}</span>
                  </span>
                  <span className="font-mono text-[10px] text-zv-muted">{a11yScore}%</span>
                </button>
                <button
                  type="button"
                  data-testid="studio-mode-pins"
                  onClick={() => {
                    $studioViewMode.set('pins');
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <IconPin size={13} className="text-zv-muted" />
                    <span>{t('studio.tab.designPins')}</span>
                  </span>
                  <span className="font-mono text-[10px] text-zv-muted">{pins.length}</span>
                </button>
                <button
                  type="button"
                  data-testid="studio-mode-tokens"
                  onClick={() => {
                    $studioViewMode.set('tokens');
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <IconPalette size={13} className="text-zv-muted" />
                  <span>{t('sidebar.sort.tokens')}</span>
                </button>
                <button
                  type="button"
                  data-testid="studio-mode-variants"
                  onClick={() => {
                    $studioViewMode.set('variants');
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <IconDeviceDesktop size={13} className="text-zv-muted" />
                  <span>{t('studio.tab.multiDeviceVariants')}</span>
                </button>
                <button
                  type="button"
                  data-testid="studio-mode-nodemap"
                  onClick={() => {
                    $studioViewMode.set('nodemap');
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <IconNetwork size={13} className="text-zv-muted" />
                  <span>{t('studio.tab.mesh2d')}</span>
                </button>
                <button
                  type="button"
                  data-testid="studio-mode-logs"
                  onClick={() => {
                    $studioViewMode.set('logs');
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <IconTerminal2 size={13} className="text-zv-muted" />
                    <span>{t('studio.tab.runtimeLogs')}</span>
                  </span>
                  <span className="font-mono text-[10px] text-zv-muted">{logs.length}</span>
                </button>
                <button
                  type="button"
                  data-testid="studio-mode-marginalia"
                  onClick={() => {
                    $studioViewMode.set('marginalia');
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <IconMessagePlus size={13} className="text-zv-muted" />
                    <span>{t('studio.marginalia.title')}</span>
                  </span>
                  {marginaliaNotes.length > 0 && (
                    <span className="font-mono text-[10px] text-zv-muted">{marginaliaNotes.length}</span>
                  )}
                </button>

                <div className="my-1 border-t border-zv-line" />

                <button
                  type="button"
                  onClick={() => {
                    exportStudioDesign('html');
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <IconDownload size={13} className="text-zv-muted" />
                  <span>{t('studio.exportHtml')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportStudioDesign('markdown');
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <IconFileText size={13} className="text-zv-muted" />
                  <span>{t('studio.exportMarkdown')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportStudioDesign('component');
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <IconSparkles size={13} className="text-zv-muted" />
                  <span>{t('studio.exportReact')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportStudioDesign('json');
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <IconCode size={13} className="text-zv-muted" />
                  <span>{t('studio.exportJson')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 3. ZERO-TOKEN NOTICE */}
      {lastEditNotice && (
        <div className="h-7 px-3 bg-zv-sunken border-b border-zv-line text-zv-secondary flex items-center justify-between text-[11px] font-mono shrink-0">
          <span>{lastEditNotice}</span>
          <span className="text-[10px] text-zv-muted">{t('studio.deterministicUpdate')}</span>
        </div>
      )}

      {/* 5. WORKBENCH BODY: COLLAPSIBLE FILE EXPLORER + MAIN SURFACE */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        {/* Collapsible File Explorer */}
        {isFileTreeOpen && (
          <aside className="w-56 border-r border-zv-line bg-zv-raised/60 flex flex-col shrink-0">
            <div className="h-9 px-3 border-b border-zv-line flex items-center justify-between">
              <span className="font-semibold text-[11px] uppercase tracking-wider text-zv-muted">
                Workspace Files
              </span>
              <button
                type="button"
                onClick={() => createNewStudioFile('document.md', 'markdown')}
                className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary"
                title="Create file"
              >
                <IconPlus size={13} />
              </button>
            </div>

            <div className="p-2 border-b border-zv-line">
              <div className="relative">
                <IconSearch size={12} className="absolute left-2 top-2 text-zv-muted" />
                <input
                  type="text"
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  placeholder={t('workspace.files.filter')}
                  className="w-full pl-6 pr-2 py-1 text-[11px] bg-zv-sunken border border-zv-line rounded text-zv-primary placeholder-zv-muted outline-hidden focus:border-zv-accent"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-1 space-y-0.5">
              {filteredWorkspaceFiles.map((wf) => {
                const isOpened = tabs.some((tabItem) => tabItem.path === wf.path || tabItem.name === wf.name);
                return (
                  <div
                    key={wf.path}
                    onClick={() => openFileInStudio(wf.path)}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded-md text-[11px] cursor-pointer transition-colors ${
                      isOpened
                        ? 'bg-zv-raised text-zv-primary font-medium border border-zv-line'
                        : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                    }`}
                  >
                    <FileTypeIcon fileName={wf.name} extension={wf.extension} size={13} />
                    <span className="truncate flex-1">{wf.name}</span>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* Main Surface */}
        <div className="flex-1 flex flex-col min-w-0 bg-zv-canvas overflow-hidden relative">
          {/* A. CANVAS / PREVIEW MODE */}
          {(viewMode === 'canvas' || viewMode === 'pins') && (
            <div
              className="relative flex-1 min-h-0 overflow-auto flex items-center justify-center p-6 bg-zv-code select-none"
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setCanvasPointer({ x: e.clientX - rect.left, y: e.clientY - rect.top });
              }}
              onMouseEnter={() => setIsCanvasPointerActive(true)}
              onMouseLeave={() => setIsCanvasPointerActive(false)}
            >
              <StudioLivingCanvasBackground
                pointerX={canvasPointer.x}
                pointerY={canvasPointer.y}
                isPointerActive={isCanvasPointerActive}
              />

              <ZavorthGhostCursor
                state={canvasGhostCursor ?? undefined}
                onRollback={() => rollbackStudioTab(activeTab.id)}
              />

              <div
                className={`transition-all duration-300 relative z-10 flex flex-col ${
                  viewport === 'iphone-17-pro'
                    ? 'w-[348px] h-[680px] rounded-[50px] bg-gradient-to-b from-zv-raised via-zv-sunken to-zv-raised p-[8px] ring-1 ring-zv-line-strong shadow-zv-lg'
                    : viewport === 'galaxy-s26-ultra'
                    ? 'w-[360px] h-[690px] rounded-[24px] bg-gradient-to-b from-zv-raised via-zv-sunken to-zv-raised p-[6px] ring-1 ring-zv-line-strong shadow-zv-lg'
                    : viewport === 'ipad-air'
                    ? 'w-[540px] h-[680px] rounded-[28px] bg-gradient-to-b from-zv-raised via-zv-sunken to-zv-raised p-[9px] ring-1 ring-zv-line-strong shadow-zv-lg'
                    : 'w-full h-full rounded-xl bg-zv-canvas border border-zv-line shadow-zv-lg overflow-hidden'
                }`}
                style={{
                  transform: `scale(${scale / 100})`,
                  transformOrigin: 'center center',
                }}
              >
                {viewport === 'iphone-17-pro' && (
                  <>
                    <span className="pointer-events-none absolute -left-[2px] top-28 h-8 w-[2px] rounded-l bg-zv-line-strong" />
                    <span className="pointer-events-none absolute -left-[2px] top-40 h-12 w-[2px] rounded-l bg-zv-line-strong" />
                    <span className="pointer-events-none absolute -right-[2px] top-36 h-16 w-[2px] rounded-r bg-zv-line-strong" />
                  </>
                )}

                {viewport === 'desktop' && (
                  <div className="h-8 px-3 bg-zv-sunken border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted font-mono shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full bg-zv-line-strong" />
                      <span className="size-2.5 rounded-full bg-zv-line-strong" />
                      <span className="size-2.5 rounded-full bg-zv-line-strong" />
                    </div>
                    <div className="px-3 py-0.5 rounded-md bg-zv-canvas text-[10.5px] text-zv-secondary border border-zv-line">
                      localhost/{activeTab.name}
                    </div>
                    <span className="text-[10px] text-zv-muted">200</span>
                  </div>
                )}

                <div
                  className={`flex-1 w-full relative overflow-hidden flex flex-col ${
                    viewport === 'iphone-17-pro'
                      ? 'rounded-[42px] bg-black ring-1 ring-black/60'
                      : viewport === 'galaxy-s26-ultra'
                      ? 'rounded-[18px] bg-black ring-1 ring-black/60'
                      : viewport === 'ipad-air'
                      ? 'rounded-[20px] bg-black ring-1 ring-black/60'
                      : ''
                  }`}
                >
                  {viewport === 'iphone-17-pro' && (
                    <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 z-20 h-[22px] w-[92px] rounded-full bg-black ring-1 ring-white/10 flex items-center justify-end pr-2.5">
                      <span className="size-2 rounded-full bg-zv-sunken/80 ring-1 ring-white/10" />
                    </div>
                  )}

                  {viewport === 'galaxy-s26-ultra' && (
                    <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 z-20 size-2.5 rounded-full bg-black ring-1 ring-white/15" />
                  )}

                  <iframe
                    ref={iframeRef}
                    title="Zavorth Studio Preview"
                    srcDoc={iframeSrcDoc}
                    onLoad={handleStudioIframeLoad}
                    sandbox="allow-scripts allow-same-origin"
                    className={`size-full bg-zv-canvas border-none ${
                      viewport === 'iphone-17-pro'
                        ? 'rounded-[42px]'
                        : viewport === 'galaxy-s26-ultra'
                        ? 'rounded-[18px]'
                        : viewport === 'ipad-air'
                        ? 'rounded-[20px]'
                        : 'rounded-b-xl'
                    }`}
                  />

                  {(viewport === 'iphone-17-pro' ||
                    viewport === 'galaxy-s26-ultra' ||
                    viewport === 'ipad-air') && (
                    <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 z-20 h-1 w-28 rounded-full bg-white/30" />
                  )}

                  {viewMode === 'pins' && (
                    <StudioDesignPinsOverlay
                      pins={pins}
                      selectedPinId={selectedPinId}
                      isPinModeActive={true}
                      onSelectPin={(id) => $studioSelectedPinId.set(id)}
                      onAddPin={(x, y, comment) => addStudioPin(x, y, comment)}
                      onResolvePin={(id) => resolveStudioPin(id)}
                      onDeletePin={(id) => deleteStudioPin(id)}
                    />
                  )}
                </div>
              </div>

              <div className="absolute bottom-4 z-10 flex items-center gap-3 px-3 py-1.5 rounded-full bg-zv-raised/90 border border-zv-line backdrop-blur-md shadow-zv-md text-[11px] text-zv-muted font-mono">
                <span className="text-zv-success flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-zv-success-solid animate-pulse" />
                  <span>Double-click text to live edit (0 tokens)</span>
                </span>
              </div>
            </div>
          )}

          {/* B. CODE MODE */}
          {viewMode === 'code' && (
            <div className="relative flex-1 flex flex-col min-h-0 overflow-hidden">
              <GhostCursorOverlay streamerState={ghostStreamer} topOffset={36} />
              <StudioCodeViewer
                content={activeTab.content}
                language={activeTab.language}
                onChange={(newContent) => updateStudioContent(activeTab.id, newContent)}
              />
            </div>
          )}

          {/* C. MARKDOWN DOCUMENT MODE */}
          {viewMode === 'document' && (
            <div className="relative flex-1 flex flex-col min-h-0 overflow-hidden">
              <GhostCursorOverlay streamerState={ghostStreamer} topOffset={40} />
              <ZavorthGhostCursor
                state={canvasGhostCursor?.agentKind === 'doc' ? canvasGhostCursor : undefined}
                onRollback={() => rollbackStudioTab(activeTab.id)}
              />
              <StudioMarkdownViewer
                content={activeTab.content}
                onChange={(newContent) => updateStudioContent(activeTab.id, newContent)}
              />
            </div>
          )}

          {/* D. PDF VIEWER MODE */}
          {viewMode === 'pdf' && (
            <StudioPdfViewer
              fileName={activeTab.name}
              content={activeTab.content}
              binaryData={activeTab.binaryData}
            />
          )}

          {/* D2. SPREADSHEET VIEWER MODE (CSV / TSV / XLSX) */}
          {viewMode === 'spreadsheet' && (
            <StudioSpreadsheetViewer
              fileName={activeTab.name}
              content={activeTab.content}
              binaryData={activeTab.binaryData}
            />
          )}

          {/* D3. OFFICE VIEWER MODE (DOCX / ODT / RTF / PPTX / ODP) */}
          {viewMode === 'office' && (
            <StudioOfficeViewer
              fileName={activeTab.name}
              filePath={activeTab.path}
              content={activeTab.content}
              binaryData={activeTab.binaryData}
            />
          )}

          {/* D4. EPUB READER MODE */}
          {viewMode === 'epub' && (
            <StudioEpubViewer
              fileName={activeTab.name}
              binaryData={activeTab.binaryData}
              rawTextFallback={activeTab.content}
            />
          )}

          {/* E. MEDIA / SVG VIEWER MODE */}
          {viewMode === 'media' && (
            <StudioMediaViewer
              fileName={activeTab.name}
              content={activeTab.content}
              binaryData={activeTab.binaryData}
            />
          )}

          {/* F. JSON / SLIDE DECK VIEWER MODE */}
          {viewMode === 'json' && (() => {
            const parsedDeck = parseSlideDeckDocument(activeTab.content);
            if (parsedDeck) {
              return (
                <div className="p-4 h-full overflow-auto" data-testid="studio-slide-deck-container">
                  <SlideDeckViewer
                    title={parsedDeck.title}
                    slides={parsedDeck.slides}
                    onUpdateSlideElement={(slideId, elementId, nextText) => {
                      updateStudioContent(
                        activeTab.id,
                        updateSlideDeckElementJson(parsedDeck, slideId, elementId, nextText),
                      );
                    }}
                  />
                </div>
              );
            }
            return (
              <StudioJsonViewer
                content={activeTab.content}
                onChange={(newContent) => updateStudioContent(activeTab.id, newContent)}
              />
            );
          })()}

          {/* G. BINARY HEX VIEWER MODE */}
          {viewMode === 'binary' && (
            <StudioBinaryViewer
              fileName={activeTab.name}
              content={activeTab.content}
              binaryData={activeTab.binaryData}
            />
          )}

          {/* H. DIFF MODE */}
          {viewMode === 'diff' && (
            <div className="relative flex-1 flex flex-col min-h-0 overflow-hidden">
              <GhostCursorOverlay streamerState={ghostStreamer} topOffset={44} />
              <StudioDiffViewer
                originalContent={activeTab.originalContent}
                currentContent={activeTab.content}
                revision={activeTab.revision}
                onRollback={() => rollbackStudioTab(activeTab.id)}
              />
            </div>
          )}

          {/* I. CRITIQUE (WCAG 2.2 AA) TAB */}
          {viewMode === 'critique' && (
            <StudioCritiqueTab
              score={a11yScore}
              findings={critiqueFindings}
              onAutoFix={autoFixA11yAudit}
            />
          )}

          {/* J. TOKENS TAB */}
          {viewMode === 'tokens' && (
            <StudioTokensTab tokens={tokens} />
          )}

          {/* K. VARIANTS TAB */}
          {viewMode === 'variants' && (
            <StudioVariantsTab
              viewport={viewport}
              layout={artboardLayout}
              onSelectViewport={(dev) => setStudioViewport(dev)}
              onSelectLayout={(lay) => setStudioArtboardLayout(lay)}
              content={iframeSrcDoc}
              scale={scale}
              onScaleChange={(s) => setStudioScale(s)}
            />
          )}

          {/* L. NODE MAP TAB */}
          {viewMode === 'nodemap' && (
            <StudioNodeMapTab
              nodes={spatialNodes}
              onUpdatePosition={(id, x, y) => updateSpatialNodePosition(id, x, y)}
            />
          )}

          {/* M. LOGS TAB */}
          {viewMode === 'logs' && (
            <StudioLogsTab
              logs={logs}
              filter={logFilter}
              search={logSearch}
              onFilterChange={(f) => $studioLogFilter.set(f)}
              onSearchChange={(s) => $studioLogSearch.set(s)}
              onClearLogs={clearStudioLogs}
            />
          )}
          {/* N. MARGINALIA DEDICATED VIEW */}
          {viewMode === 'marginalia' && (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-zv-canvas">
              <MarginaliaGutter fullWidth />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
