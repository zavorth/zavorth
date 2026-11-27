import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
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
  IconLayoutGrid,
  IconNetwork,
  IconTerminal2,
  IconMessagePlus,
} from '@tabler/icons-react';
import { MarginaliaGutter } from './marginalia/MarginaliaGutter';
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
import { StudioCodeViewer } from './viewers/StudioCodeViewer';
import { StudioMediaViewer } from './viewers/StudioMediaViewer';
import { StudioJsonViewer } from './viewers/StudioJsonViewer';
import { StudioBinaryViewer } from './viewers/StudioBinaryViewer';
import { StudioDiffViewer } from './viewers/StudioDiffViewer';

import { StudioCritiqueTab } from './tabs/StudioCritiqueTab';
import { StudioDesignPinsOverlay } from './tabs/StudioDesignPinsOverlay';
import { StudioTokensTab } from './tabs/StudioTokensTab';
import { StudioVariantsTab } from './tabs/StudioVariantsTab';
import { StudioNodeMapTab } from './tabs/StudioNodeMapTab';
import { StudioLogsTab } from './tabs/StudioLogsTab';

const WORKSPACE_FILES = [
  { name: 'index.html', path: 'index.html', extension: 'html', language: 'html' },
  { name: 'README.md', path: 'README.md', extension: 'md', language: 'markdown' },
  { name: 'config.json', path: 'config.json', extension: 'json', language: 'json' },
  { name: 'brand-mark.svg', path: 'brand-mark.svg', extension: 'svg', language: 'svg' },
  { name: 'specification.pdf', path: 'specification.pdf', extension: 'pdf', language: 'pdf' },
  { name: 'firmware-dump.bin', path: 'firmware-dump.bin', extension: 'bin', language: 'binary' },
  { name: 'agent-runtime.ts', path: 'agent-runtime.ts', extension: 'ts', language: 'typescript' },
];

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
  const [isMarginaliaOpen, setIsMarginaliaOpen] = useState(false);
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
  const [fileFilter, setFileFilter] = useState<string>('');

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);
  const toolsRef = useRef<HTMLDivElement | null>(null);

  const activeTab = useMemo(() => {
    return tabs.find((tab) => tab.id === activeTabId) || tabs[0];
  }, [tabs, activeTabId]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setIsToolsMenuOpen(false);
      }
    };
    if (isExportMenuOpen || isToolsMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isExportMenuOpen, isToolsMenuOpen]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'zavorth:design:direct-edit') {
        const { previousText, newText } = event.data as { previousText?: string; newText?: string };
        if (typeof previousText === 'string' && typeof newText === 'string') {
          applyDirectEdit(activeTab.id, previousText, newText);
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [activeTab.id]);

  useEffect(() => {
    $activeDocumentHtml.set(activeTab.content);
    registerStudioDocumentUpdater((newHtml) => {
      updateStudioContent(activeTab.id, newHtml);
    });
    return () => registerStudioDocumentUpdater(null);
  }, [activeTab.id, activeTab.content]);

  const iframeSrcDoc = useMemo(() => {
    if (activeTab.language !== 'html' && activeTab.language !== 'svg') {
      return `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:24px;color:#94a3b8;background:#090a0f;"><h3>Preview available for HTML & Canvas</h3><p>Switch to Code or Document mode to inspect.</p></body></html>`;
    }
    const wysiwygScript = buildWysiwygScript();
    if (activeTab.content.includes('</body>')) {
      return activeTab.content.replace('</body>', `${wysiwygScript}</body>`);
    }
    return `${activeTab.content}${wysiwygScript}`;
  }, [activeTab.content, activeTab.language]);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(activeTab.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const filteredWorkspaceFiles = useMemo(() => {
    if (!fileFilter.trim()) return WORKSPACE_FILES;
    const lower = fileFilter.toLowerCase();
    return WORKSPACE_FILES.filter((f) => f.name.toLowerCase().includes(lower));
  }, [fileFilter]);

  return (
    <div data-testid="zavorth-studio-pane" className="flex-1 flex flex-col h-full bg-zv-canvas overflow-hidden select-none text-[12px]">
      {/* 1. UNIFIED STUDIO TOOLBAR */}
      <header className="h-10 px-3 bg-zv-canvas border-b border-zv-line flex items-center justify-between gap-2 shrink-0 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={toggleStudioFileTree}
            className={`size-7 rounded-md flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isFileTreeOpen
                ? 'bg-zv-raised text-zv-primary border border-zv-line'
                : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
            title={isFileTreeOpen ? 'Collapse File Tree' : 'Expand File Tree'}
          >
            {isFileTreeOpen ? <IconLayoutSidebarLeftCollapse size={15} /> : <IconLayoutSidebar size={15} />}
          </button>

          <div className="flex items-center gap-1.5 min-w-0 bg-zv-raised/70 px-2 py-0.5 rounded-md border border-zv-line">
            <FileTypeIcon fileName={activeTab.name} extension={activeTab.language} size={13} />
            <span className="font-medium text-[11.5px] text-zv-primary truncate max-w-[140px]">
              {activeTab.name}
            </span>
            {activeTab.isDirty && (
              <span className="size-1.5 rounded-full bg-zv-success-solid shrink-0 animate-pulse" title={t('files.unsavedChanges')} />
            )}
            <span className="rounded px-1 py-0.5 font-mono text-[9px] bg-zv-sunken text-zv-muted shrink-0">
              {t('studio.revisionShort', { rev: activeTab.revision })}
            </span>
          </div>
        </div>

        {/* Center: Primary View Mode Switcher */}
        <div className="flex items-center p-0.5 rounded-lg bg-zv-sunken border border-zv-line text-[11px] font-medium">
          {activeTab.fileType === 'html' && (
            <button
              type="button"
              data-testid="studio-mode-canvas"
              onClick={() => $studioViewMode.set('canvas')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                viewMode === 'canvas' || viewMode === 'pins'
                  ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconEye size={12} />
              <span>Canvas</span>
            </button>
          )}

          {activeTab.fileType === 'markdown' && (
            <button
              type="button"
              data-testid="studio-mode-document"
              onClick={() => $studioViewMode.set('document')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                viewMode === 'document'
                  ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconFileText size={12} />
              <span>Document</span>
            </button>
          )}

          {activeTab.fileType === 'pdf' && (
            <button
              type="button"
              data-testid="studio-mode-pdf"
              onClick={() => $studioViewMode.set('pdf')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                viewMode === 'pdf'
                  ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconFileText size={12} />
              <span>PDF Viewer</span>
            </button>
          )}

          {(activeTab.fileType === 'media' || activeTab.fileType === 'svg') && (
            <button
              type="button"
              data-testid="studio-mode-media"
              onClick={() => $studioViewMode.set('media')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                viewMode === 'media'
                  ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconEye size={12} />
              <span>Visualizer</span>
            </button>
          )}

          {activeTab.fileType === 'json' && (
            <button
              type="button"
              data-testid="studio-mode-json"
              onClick={() => $studioViewMode.set('json')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                viewMode === 'json'
                  ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconEye size={12} />
              <span>JSON Tree</span>
            </button>
          )}

          {activeTab.fileType === 'binary' && (
            <button
              type="button"
              data-testid="studio-mode-binary"
              onClick={() => $studioViewMode.set('binary')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                viewMode === 'binary'
                  ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconCode size={12} />
              <span>Hex Dump</span>
            </button>
          )}

          {activeTab.fileType !== 'binary' && (
            <button
              type="button"
              data-testid="studio-mode-code"
              onClick={() => $studioViewMode.set('code')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                viewMode === 'code'
                  ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              <IconCode size={12} />
              <span>{t('team.code')}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="studio-mode-diff"
            onClick={() => $studioViewMode.set('diff')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
              viewMode === 'diff'
                ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                : 'text-zv-muted hover:text-zv-primary'
            }`}
          >
            <IconGitCompare size={12} />
            <span>{t('studio.modeDiff')}</span>
          </button>
        </div>

        {/* Right: Device Selector, Analytical Surfaces Menu, Marginalia, Save, Export */}
        <div className="flex items-center gap-1 shrink-0">
          {(viewMode === 'canvas' || viewMode === 'pins') && (
            <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded-md border border-zv-line mr-1">
              <button
                type="button"
                data-testid="studio-viewport-desktop"
                onClick={() => setStudioViewport('desktop')}
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'desktop'
                    ? 'bg-zv-raised text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
                title="Desktop"
              >
                <IconDeviceDesktop size={13} />
              </button>
              <button
                type="button"
                data-testid="studio-viewport-ipad"
                onClick={() => setStudioViewport('ipad-air')}
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'ipad-air'
                    ? 'bg-zv-raised text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
                title="iPad Air"
              >
                <IconDeviceTablet size={13} />
              </button>
              <button
                type="button"
                data-testid="studio-viewport-iphone"
                onClick={() => setStudioViewport('iphone-17-pro')}
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'iphone-17-pro'
                    ? 'bg-zv-raised text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
                title="iPhone 17 Pro"
              >
                <IconDeviceMobile size={13} />
              </button>
              <button
                type="button"
                data-testid="studio-viewport-galaxy"
                onClick={() => setStudioViewport('galaxy-s26-ultra')}
                className={`px-1.5 h-6 rounded flex items-center justify-center font-mono text-[9.5px] transition-colors cursor-pointer ${
                  viewport === 'galaxy-s26-ultra'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
                title="Galaxy S26 Ultra"
              >
                S26
              </button>
            </div>
          )}

          {/* Analytical Surfaces Popover Menu */}
          <div className="relative" ref={toolsRef}>
            <button
              type="button"
              data-testid="studio-tools-menu-btn"
              onClick={() => setIsToolsMenuOpen((prev) => !prev)}
              className={`size-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                ['critique', 'pins', 'tokens', 'variants', 'nodemap', 'logs'].includes(viewMode) ||
                isToolsMenuOpen
                  ? 'bg-zv-raised text-zv-primary border border-zv-line'
                  : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
              }`}
              title="Studio Surfaces & Diagnostics"
            >
              <IconLayoutGrid size={14} />
            </button>

            {isToolsMenuOpen && (
              <div className="absolute right-0 top-8 z-50 flex w-56 flex-col rounded-xl border border-zv-line bg-zv-raised p-1.5 text-[11.5px] shadow-zv-lg backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100">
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
                    <IconShieldCheck size={13} className="text-zv-success" />
                    <span>WCAG 2.2 AA</span>
                  </span>
                  <span className="rounded bg-zv-success-soft text-zv-success px-1.5 py-0.5 font-mono text-[9.5px]">
                    {a11yScore}%
                  </span>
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
                    <IconPin size={13} className="text-zv-warning" />
                    <span>Design Pins</span>
                  </span>
                  <span className="rounded bg-zv-warning-soft text-zv-warning px-1.5 py-0.5 font-mono text-[9.5px]">
                    {pins.length}
                  </span>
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
                  <IconPalette size={13} className="text-zv-violet" />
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
                  <IconDeviceDesktop size={13} className="text-zv-info" />
                  <span>Multi-Device Variants</span>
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
                  <IconNetwork size={13} className="text-zv-accent" />
                  <span>2D Mesh</span>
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
                    <IconTerminal2 size={13} className="text-zv-success" />
                    <span>Runtime Logs</span>
                  </span>
                  <span className="rounded bg-zv-sunken text-zv-muted px-1.5 py-0.5 font-mono text-[9.5px]">
                    {logs.length}
                  </span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="studio-marginalia-toggle"
            onClick={() => setIsMarginaliaOpen((prev) => !prev)}
            className={`size-7 rounded-md flex items-center justify-center relative transition-colors cursor-pointer ${
              isMarginaliaOpen
                ? 'bg-zv-info-soft text-zv-info'
                : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
            title={t('studio.marginalia.title')}
          >
            <IconMessagePlus size={14} />
            {marginaliaNotes.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 size-3.5 rounded-full bg-zv-info text-zv-canvas font-mono text-[8.5px] font-bold flex items-center justify-center">
                {marginaliaNotes.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyCode}
            className="size-7 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            title={copied ? 'Copied!' : 'Copy buffer content'}
          >
            {copied ? <IconCheck size={13} className="text-zv-success" /> : <IconCopy size={13} />}
          </button>

          <button
            type="button"
            onClick={() => saveStudioTab(activeTab.id)}
            disabled={!activeTab.isDirty}
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
              activeTab.isDirty
                ? 'bg-zv-accent text-white border-transparent hover:opacity-90 shadow-xs'
                : 'bg-transparent text-zv-muted border-transparent opacity-50 cursor-default'
            }`}
            title={t('files.saveFile')}
          >
            <IconDeviceFloppy size={12} />
            <span>{t('action.save')}</span>
          </button>

          <div className="relative" ref={exportRef}>
            <button
              type="button"
              className="size-7 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              onClick={() => setIsExportMenuOpen(!isExportMenuOpen)}
              title="Export artifact bundle"
            >
              <IconDownload size={13} />
            </button>

            {isExportMenuOpen && (
              <div className="absolute right-0 top-8 z-50 flex w-48 flex-col rounded-xl border border-zv-line bg-zv-raised p-1 text-[11.5px] shadow-zv-lg backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100">
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('html');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconCode size={13} className="text-zv-warning" />
                  <span>{t('studio.exportHtml')}</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('markdown');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconFileText size={13} className="text-zv-info" />
                  <span>{t('studio.exportMarkdown')}</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('component');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconSparkles size={13} className="text-zv-violet" />
                  <span>{t('studio.exportReact')}</span>
                </button>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={() => {
                    exportStudioDesign('json');
                    setIsExportMenuOpen(false);
                  }}
                >
                  <IconCheck size={13} className="text-zv-success" />
                  <span>{t('studio.exportJson')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 2. ZERO-TOKEN NOTICE */}
      {lastEditNotice && (
        <div className="h-7 px-3 bg-zv-success-soft border-b border-zv-line-success/20 text-zv-success flex items-center justify-between text-[11px] font-mono animate-in slide-in-from-top-1 duration-200 shrink-0">
          <div className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-zv-success-solid animate-pulse" />
            <span>{lastEditNotice}</span>
          </div>
          <span className="text-[10px] text-zv-success">Deterministic Zero-Token Update</span>
        </div>
      )}

      {/* 4. MULTI-TAB STRIP */}
      <div className="h-8 bg-zv-sunken/40 border-b border-zv-line flex items-center px-1.5 overflow-x-auto scrollbar-none gap-1 shrink-0">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              data-testid={`studio-tab-${tab.name}`}
              onClick={() => selectStudioTab(tab.id)}
              className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-t-md text-[11.5px] font-medium cursor-pointer transition-colors border-t border-x ${
                isActive
                  ? 'bg-zv-canvas text-zv-primary border-zv-line border-b-transparent shadow-xs'
                  : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              <FileTypeIcon fileName={tab.name} extension={tab.language} size={12} />
              <span className="truncate max-w-[130px]">{tab.name}</span>
              {tab.isDirty && (
                <span className="size-1.5 rounded-full bg-zv-success-solid shrink-0" title={t('files.unsavedChanges')} />
              )}
              {tabs.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeStudioTab(tab.id);
                  }}
                  className="p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-opacity"
                  title={t('workspace.files.closeTab')}
                >
                  <IconX size={10} />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => createNewStudioFile('untitled.md', 'markdown')}
          className="size-6 rounded flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer ml-1"
          title={t('studio.newFile')}
        >
          <IconPlus size={12} />
        </button>
      </div>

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

              <div
                className={`transition-all duration-300 overflow-hidden relative z-10 flex flex-col ${
                  viewport === 'iphone-17-pro'
                    ? 'w-[340px] h-[640px] rounded-[42px] bg-black border-[4px] border-zv-line p-3 shadow-2xl'
                    : viewport === 'galaxy-s26-ultra'
                    ? 'w-[356px] h-[660px] rounded-[24px] bg-black border-[3px] border-zv-line-strong p-2.5 shadow-2xl'
                    : viewport === 'ipad-air'
                    ? 'w-[520px] h-[640px] rounded-[26px] bg-black border-[4px] border-zv-line p-2.5 shadow-2xl'
                    : 'w-full h-full rounded-xl bg-black border border-zv-line shadow-zv-lg'
                }`}
                style={{
                  transform: `scale(${scale / 100})`,
                  transformOrigin: 'center center',
                }}
              >
                {viewport === 'iphone-17-pro' && (
                  <div className="relative mb-2 flex h-5 items-center justify-center shrink-0">
                    <div className="h-4 w-24 rounded-full bg-zv-sunken border border-zv-line flex items-center justify-end px-2">
                      <div className="size-2 rounded-full bg-zv-violet" />
                    </div>
                  </div>
                )}

                {viewport === 'galaxy-s26-ultra' && (
                  <div className="relative mb-1.5 flex h-4 items-center justify-center shrink-0">
                    <div className="size-2.5 rounded-full bg-zv-sunken border border-zv-line" />
                  </div>
                )}

                {viewport === 'desktop' && (
                  <div className="h-7 px-3 bg-zv-sunken border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted font-mono shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-zv-danger-solid" />
                      <span className="size-2 rounded-full bg-zv-warning-solid" />
                      <span className="size-2 rounded-full bg-zv-success-solid" />
                    </div>
                    <div className="px-3 py-0.5 rounded bg-zv-raised text-[10px] text-zv-secondary border border-zv-line">
                      https://app.local/{activeTab.name}
                    </div>
                    <span className="text-[10px] text-zv-success">● 200 OK</span>
                  </div>
                )}

                <div className="flex-1 w-full relative overflow-hidden">
                  <iframe
                    ref={iframeRef}
                    title="Zavorth Studio Preview"
                    srcDoc={iframeSrcDoc}
                    sandbox="allow-scripts allow-same-origin"
                    className={`size-full bg-zv-canvas border-none ${
                      viewport === 'iphone-17-pro'
                        ? 'rounded-[28px]'
                        : viewport === 'ipad-air'
                        ? 'rounded-[16px]'
                        : 'rounded-b-xl'
                    }`}
                  />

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
            <StudioCodeViewer
              content={activeTab.content}
              language={activeTab.language}
              onChange={(newContent) => updateStudioContent(activeTab.id, newContent)}
            />
          )}

          {/* C. MARKDOWN DOCUMENT MODE */}
          {viewMode === 'document' && (
            <StudioMarkdownViewer
              content={activeTab.content}
              onChange={(newContent) => updateStudioContent(activeTab.id, newContent)}
            />
          )}

          {/* D. PDF VIEWER MODE */}
          {viewMode === 'pdf' && (
            <StudioPdfViewer
              fileName={activeTab.name}
              content={activeTab.content}
              binaryData={activeTab.binaryData}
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

          {/* F. JSON VIEWER MODE */}
          {viewMode === 'json' && (
            <StudioJsonViewer
              content={activeTab.content}
              onChange={(newContent) => updateStudioContent(activeTab.id, newContent)}
            />
          )}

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
            <StudioDiffViewer
              originalContent={activeTab.originalContent}
              currentContent={activeTab.content}
              revision={activeTab.revision}
              onRollback={() => rollbackStudioTab(activeTab.id)}
            />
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
        </div>
        {isMarginaliaOpen && (
          <div className="absolute right-0 top-0 bottom-0 z-30 flex shadow-zv-lg">
            <MarginaliaGutter />
          </div>
        )}
      </div>
    </div>
  );
};
