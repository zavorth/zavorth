import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  IconGitCompare,
  IconDeviceFloppy,
  IconDownload,
  IconCheck,
  IconPlus,
  IconX,
  IconShieldCheck,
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
  rollbackStudioTab,
  applyDirectEdit,
  autoFixA11yAudit,
  addStudioPin,
  resolveStudioPin,
  deleteStudioPin,
  clearStudioLogs,
  updateSpatialNodePosition,
  createNewStudioFile,
  setStudioNotice,
  setStudioScale,
  setStudioViewport,
  setStudioArtboardLayout,
  toggleStudioFileTree,
  openFileInStudio,
} from '../../../core/studio/StudioStore';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import {
  decodeStudioDesignFormats,
  requestStudioDesignDownload,
  studioBufferToExportText,
  studioExportTitle,
  type StudioDesignExportFormat,
} from '@/core/studio/StudioDesignExport';

import { FileTypeIcon } from '../workspace/FileTypeIcon';
import { StudioLivingCanvasBackground } from './StudioLivingCanvasBackground';
import { StudioLocalDraftDiff } from './StudioLocalDraftDiff';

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

type StudioExportFormatsStatus = 'idle' | 'loading' | 'ready' | 'unavailable';
type StudioDiffProps = React.ComponentProps<typeof StudioDiffViewer>;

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
  const [copyPending, setCopyPending] = useState<boolean>(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState<boolean>(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState<boolean>(false);
  const [isDeviceMenuOpen, setIsDeviceMenuOpen] = useState<boolean>(false);
  const [fileFilter, setFileFilter] = useState<string>('');
  const [isWrapped, setIsWrapped] = useState<boolean>(true);
  const [exportFormats, setExportFormats] = useState<readonly StudioDesignExportFormat[]>([]);
  const [exportFormatsStatus, setExportFormatsStatus] = useState<StudioExportFormatsStatus>('idle');
  const [exportFormatsError, setExportFormatsError] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);
  const toolsRef = useRef<HTMLDivElement | null>(null);
  const deviceRef = useRef<HTMLDivElement | null>(null);
  const codeSurfaceRef = useRef<HTMLDivElement | null>(null);
  const exportRequestGeneration = useRef(0);
  const copyOperationRef = useRef(0);
  const copyPendingRef = useRef(false);
  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeTab = useMemo(() => {
    return tabs.find((tab) => tab.id === activeTabId) || tabs[0];
  }, [tabs, activeTabId]);

  const noticeText = useMemo(() => {
    if (!lastEditNotice) return null;
    if (typeof lastEditNotice === 'string') return lastEditNotice;
    switch (lastEditNotice.key) {
      case 'toast.success.fileRolledBack':
        return t('toast.success.fileRolledBack');
      case 'studio.notice.directEdit':
        return t('studio.notice.directEdit', { text: lastEditNotice.values.text });
      case 'studio.notice.fileCreated':
        return t('studio.notice.fileCreated', { name: lastEditNotice.values.name });
      case 'studio.notice.exportRequested':
        return t('studio.notice.exportRequested');
      case 'studio.notice.exportUnavailable':
        return lastEditNotice.values.error
          ? t('studio.notice.exportUnavailableDetail', { error: lastEditNotice.values.error })
          : t('studio.notice.exportUnavailable');
      case 'studio.notice.exportFailed':
        return t('studio.notice.exportFailed', { error: lastEditNotice.values.error });
      case 'studio.notice.copyFailed':
        return t('studio.notice.copyFailed', { error: lastEditNotice.values.error });
      default:
        return null;
    }
  }, [lastEditNotice, t]);

  useEffect(() => () => {
    copyOperationRef.current += 1;
    copyPendingRef.current = false;
    if (copyResetTimerRef.current) clearTimeout(copyResetTimerRef.current);
  }, []);

  const loadExportFormats = useCallback(async () => {
    const generation = exportRequestGeneration.current + 1;
    exportRequestGeneration.current = generation;
    setExportFormatsStatus('loading');
    setExportFormatsError(null);

    const client = getRendererGatewayClient();
    if (!client) {
      if (exportRequestGeneration.current === generation) {
        setExportFormats([]);
        setExportFormatsStatus('unavailable');
      }
      setStudioNotice({
        tone: 'error',
        key: 'studio.notice.exportUnavailable',
        values: {},
      });
      return;
    }

    try {
      const payload = await client.listDesignFormats();
      if (exportRequestGeneration.current !== generation) return;
      const decoded = decodeStudioDesignFormats(payload);
      if (!decoded.ok) {
        setExportFormats([]);
        setExportFormatsStatus('unavailable');
        setExportFormatsError(decoded.error);
        setStudioNotice({
          tone: 'error',
          key: 'studio.notice.exportUnavailable',
          values: { error: decoded.error },
        });
        return;
      }
      setExportFormats(decoded.formats);
      setExportFormatsStatus('ready');
    } catch (error: unknown) {
      if (exportRequestGeneration.current !== generation) return;
      const message = error instanceof Error ? error.message : String(error);
      setExportFormats([]);
      setExportFormatsStatus('unavailable');
      setExportFormatsError(message);
      setStudioNotice({
        tone: 'error',
        key: 'studio.notice.exportUnavailable',
        values: { error: message },
      });
    }
  }, []);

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
    if (isExportMenuOpen) void loadExportFormats();
  }, [isExportMenuOpen, loadExportFormats]);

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
      return `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:24px;color:#94a3b8;background:#090a0f;"><h3>${t('studio.preview.unavailableTitle')}</h3><p>${t('studio.preview.unavailableDescription')}</p></body></html>`;
    }
    const wysiwygScript = buildWysiwygScript();
    if (activeTab.content.includes('</body>')) {
      return activeTab.content.replace('</body>', `${wysiwygScript}</body>`);
    }
    return `${activeTab.content}${wysiwygScript}`;
  }, [activeTab.content, activeTab.language, t]);

  const handleCopyCode = async () => {
    if (copyPendingRef.current) return;
    const operation = ++copyOperationRef.current;
    copyPendingRef.current = true;
    setCopyPending(true);
    setCopied(false);
    if (copyResetTimerRef.current) clearTimeout(copyResetTimerRef.current);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error(t('studio.error.clipboardUnavailable'));
      }
      await navigator.clipboard.writeText(activeTab.content);
      if (operation !== copyOperationRef.current) return;
      $studioLastEditNotice.set(null);
      setCopied(true);
      copyResetTimerRef.current = setTimeout(() => {
        if (operation === copyOperationRef.current) setCopied(false);
      }, 2000);
    } catch (error: unknown) {
      if (operation !== copyOperationRef.current) return;
      setStudioNotice({
        tone: 'error',
        key: 'studio.notice.copyFailed',
        values: { error: error instanceof Error ? error.message : String(error) },
      });
    } finally {
      if (operation === copyOperationRef.current) {
        copyPendingRef.current = false;
        setCopyPending(false);
      }
    }
  };

  const handleExport = async (format: StudioDesignExportFormat) => {
    const client = getRendererGatewayClient();
    if (!client) {
      setStudioNotice({
        tone: 'error',
        key: 'studio.notice.exportUnavailable',
        values: {},
      });
      return;
    }

    const exportText = studioBufferToExportText(activeTab.content, activeTab.language);
    if (exportText.trim().length === 0) {
      setStudioNotice({
        tone: 'error',
        key: 'studio.notice.exportFailed',
        values: { error: t('studio.error.emptyDraft') },
      });
      return;
    }

    setExportingFormat(format.format);
    try {
      const result = await requestStudioDesignDownload(
        client,
        {
          format: format.format,
          title: studioExportTitle(activeTab.name),
          markdownText: exportText,
        },
        exportFormats,
      );
      if (!result.ok) {
        setStudioNotice({
          tone: 'error',
          key: 'studio.notice.exportFailed',
          values: { error: result.error },
        });
        return;
      }

      setStudioNotice({
        tone: 'success',
        key: 'studio.notice.exportRequested',
        values: {},
      });
      setIsExportMenuOpen(false);
    } finally {
      setExportingFormat(null);
    }
  };

  const handleWrapToggle = () => {
    codeSurfaceRef.current
      ?.querySelector<HTMLButtonElement>('button[title="Toggle Soft Word Wrap"]')
      ?.click();
  };

  const handleCodeSurfaceClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element
      && event.target.closest('button[title="Toggle Soft Word Wrap"]')) {
      setIsWrapped((current) => !current);
    }
  };

  const filteredWorkspaceFiles = useMemo(() => {
    if (!fileFilter.trim()) return WORKSPACE_FILES;
    const lower = fileFilter.toLowerCase();
    return WORKSPACE_FILES.filter((f) => f.name.toLowerCase().includes(lower));
  }, [fileFilter]);

  const diffViewerProps: StudioDiffProps = {
    originalContent: activeTab.originalContent,
    currentContent: activeTab.content,
    revision: activeTab.revision,
    onRollback: () => rollbackStudioTab(activeTab.id),
  };
  const noticeTone = typeof lastEditNotice === 'object' && lastEditNotice !== null
    ? lastEditNotice.tone
    : 'info';

  return (
    <div data-testid="zavorth-studio-pane" className="flex-1 flex flex-col h-full bg-zv-canvas overflow-hidden select-none text-[12px]">
      {/* 1. BROWSER-STYLE TAB BAR */}
      <div
        data-testid="studio-browser-tabs"
        className="h-10 bg-zv-sunken/50 border-b border-zv-line flex items-center px-2 overflow-x-auto scrollbar-none gap-1 shrink-0"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              data-testid={`studio-tab-${tab.name}`}
              onClick={() => selectStudioTab(tab.id)}
              className={`group flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] cursor-pointer transition-colors shrink-0 border ${
                isActive
                  ? 'bg-zv-raised text-zv-primary font-medium border-zv-line shadow-xs'
                  : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover/60 hover:text-zv-primary'
              }`}
            >
              <FileTypeIcon fileName={tab.name} extension={tab.language} size={13} />
              <span className="truncate max-w-[150px]">{tab.name}</span>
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
                  className={`p-0.5 rounded-full hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-opacity cursor-pointer ${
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
          title={t('studio.action.newDocument')}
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
          <span className="rounded-full bg-zv-sunken px-2 py-0.5 text-[9.5px] font-semibold text-zv-secondary border border-zv-line uppercase tracking-wider font-mono shrink-0">
            {t('studio.status.localDraft')}
          </span>
          {(viewMode === 'canvas' || viewMode === 'pins') && (
            <span className="rounded-full bg-zv-sunken px-2 py-0.5 text-[9.5px] text-zv-muted border border-zv-line font-mono shrink-0">
              {t('studio.status.localPreview')}
            </span>
          )}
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
                JSON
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
                Hex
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

            {activeTab.fileType !== 'binary' && (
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
                <span className="flex items-center gap-1">
                  <IconGitCompare size={11} />
                  {t('studio.mode.diff')}
                </span>
              </button>
            )}
          </div>

          {(viewMode === 'canvas' || viewMode === 'pins') && (
            <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded-md border border-zv-line">
              <button
                type="button"
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'iphone-17-pro' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                }`}
                onClick={() => setStudioViewport('iphone-17-pro')}
                title={t('studio.viewport.mobile')}
              >
                <IconDeviceMobile size={13} />
              </button>
              <button
                type="button"
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'ipad-air' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                }`}
                onClick={() => setStudioViewport('ipad-air')}
                title={t('studio.viewport.tablet')}
              >
                <IconDeviceTablet size={13} />
              </button>
              <button
                type="button"
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'desktop' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                }`}
                onClick={() => setStudioViewport('desktop')}
                title={t('studio.viewport.desktop')}
              >
                <IconDeviceDesktop size={13} />
              </button>
            </div>
          )}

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
                    ? t('studio.viewport.desktop')
                    : viewport === 'ipad-air'
                      ? t('studio.viewport.tablet')
                      : viewport === 'iphone-17-pro'
                        ? t('studio.viewport.mobile')
                        : t('studio.viewport.galaxy')}
                </span>
                <IconChevronDown size={11} className="text-zv-muted" />
              </button>

              {isDeviceMenuOpen && (
                <div className="absolute right-0 top-8 z-50 flex w-52 flex-col rounded-xl border border-zv-line bg-zv-raised p-1 text-[11.5px] shadow-zv-lg backdrop-blur-xl">
                  {(
                    [
                      { id: 'desktop', label: t('studio.viewport.desktop'), size: t('studio.viewport.responsive'), icon: 'desktop' },
                      { id: 'ipad-air', label: t('studio.viewport.tablet'), size: '820x1180', icon: 'tablet' },
                      { id: 'iphone-17-pro', label: t('studio.viewport.mobile'), size: '393x852', icon: 'mobile' },
                      { id: 'galaxy-s26-ultra', label: t('studio.viewport.galaxy'), size: '412x915', icon: 'mobile' },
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

          <button
            type="button"
            data-testid="studio-copy-code"
            disabled={copyPending}
            onClick={() => void handleCopyCode()}
            className="size-7 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-50"
            title={copied ? t('studio.action.copied') : t('studio.action.copy')}
            aria-label={copied ? t('studio.action.copied') : t('studio.action.copy')}
          >
            {copied ? <IconCheck size={13} className="text-zv-success" /> : <IconCopy size={13} />}
          </button>

          <button
            type="button"
            data-testid="studio-save-unavailable"
            disabled
            aria-disabled="true"
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-transparent bg-transparent text-zv-muted opacity-60 cursor-not-allowed"
            title={t('studio.action.saveUnavailable')}
          >
            <IconDeviceFloppy size={12} />
            <span>{t('studio.action.saveUnavailable')}</span>
          </button>

          <div className="relative" ref={exportRef}>
            <button
              type="button"
              data-testid="studio-export-menu-toggle"
              className="size-7 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              onClick={() => setIsExportMenuOpen((current) => !current)}
              title={t('studio.action.export')}
              aria-label={t('studio.action.export')}
              aria-haspopup="menu"
              aria-expanded={isExportMenuOpen}
            >
              <IconDownload size={13} />
            </button>

            {isExportMenuOpen && (
              <div
                role="menu"
                aria-label={t('studio.action.export')}
                className="absolute right-0 top-8 z-50 flex w-72 flex-col rounded-xl border border-zv-line bg-zv-raised p-1 text-[11.5px] shadow-zv-lg backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100"
              >
                <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zv-muted">
                  {t('studio.action.export')}
                </div>
                <div className="px-2.5 pb-1.5 text-[10.5px] text-zv-muted">
                  {t('studio.export.activeBuffer')}
                </div>

                {exportFormatsStatus === 'loading' && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="rounded-lg bg-zv-sunken px-2.5 py-2 text-zv-muted"
                  >
                    {t('studio.export.loading')}
                  </div>
                )}

                {exportFormatsStatus === 'unavailable' && (
                  <div
                    role="status"
                    aria-live="polite"
                    data-testid="studio-export-unavailable"
                    className="rounded-lg bg-zv-danger-soft px-2.5 py-2 text-zv-danger"
                  >
                    {exportFormatsError
                      ? t('studio.notice.exportUnavailableDetail', { error: exportFormatsError })
                      : t('studio.notice.exportUnavailable')}
                  </div>
                )}

                {exportFormatsStatus === 'ready' && exportFormats.length === 0 && (
                  <div className="rounded-lg bg-zv-sunken px-2.5 py-2 text-zv-muted">
                    {t('studio.export.noFormats')}
                  </div>
                )}

                {exportFormats.map((format) => (
                  <button
                    key={format.format}
                    type="button"
                    role="menuitem"
                    data-testid={`studio-export-format-${format.format}`}
                    disabled={exportingFormat !== null}
                    className="flex flex-col gap-0.5 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                    onClick={() => void handleExport(format)}
                  >
                    <span className="font-medium">
                      {exportingFormat === format.format ? '…' : format.label}
                    </span>
                    <span className="text-[10px] text-zv-muted">{format.description}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Overflow Menu for advanced Studio tools, files, and marginalia. */}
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
              title={t('workspace.moreOptions')}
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
                  <span>{isFileTreeOpen ? `${t('action.hide')} ${t('common.files')}` : t('studio.files.workspace')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleCopyCode();
                    setIsToolsMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  {copied ? <IconCheck size={13} className="text-zv-muted" /> : <IconCopy size={13} className="text-zv-muted" />}
                  <span>{t('studio.copyCode')}</span>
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
                    <span>{t('studio.audit.title')}</span>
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
                    <span>{t('studio.menu.designPins')}</span>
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
                  <span>{t('studio.menu.variants')}</span>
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
                  <span>{t('studio.menu.nodeMap')}</span>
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
                    <span>{t('studio.menu.runtimeLogs')}</span>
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

              </div>
            )}
          </div>
        </div>
      </header>

      {lastEditNotice && noticeText && (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-testid="studio-notice"
          className={`min-h-7 px-3 border-b flex items-center text-[11px] font-mono animate-in slide-in-from-top-1 duration-200 shrink-0 ${
            noticeTone === 'error'
              ? 'bg-zv-danger-soft border-zv-line-danger/20 text-zv-danger'
              : noticeTone === 'info'
                ? 'bg-zv-info-soft border-zv-line-info/20 text-zv-info'
                : 'bg-zv-success-soft border-zv-line-success/20 text-zv-success'
          }`}
        >
          <span>{noticeText}</span>
        </div>
      )}

      {/* 5. WORKBENCH BODY: COLLAPSIBLE FILE EXPLORER + MAIN SURFACE */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        {/* Collapsible File Explorer */}
        {isFileTreeOpen && (
          <aside className="w-56 border-r border-zv-line bg-zv-raised/60 flex flex-col shrink-0">
            <div className="h-9 px-3 border-b border-zv-line flex items-center justify-between">
              <span className="font-semibold text-[11px] uppercase tracking-wider text-zv-muted">
                {t('studio.files.workspace')}
              </span>
              <button
                type="button"
                onClick={() => createNewStudioFile('document.md', 'markdown')}
                className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary"
                title={t('studio.action.newDocument')}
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
                      {t('studio.status.localPreview')} · {activeTab.name}
                    </div>
                    <span className="text-[10px] text-zv-muted">{t('studio.status.localPreview')}</span>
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
                    title={`Zavorth Studio ${t('studio.status.localPreview')}`}
                    srcDoc={iframeSrcDoc}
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
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setStudioScale(scale - 10)}
                    disabled={scale <= 50}
                    className="p-1 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-40"
                    title={t('studio.action.zoomOut')}
                  >
                    <IconZoomOut size={12} />
                  </button>
                  <span className="w-10 text-center text-zv-primary font-medium">{scale}%</span>
                  <button
                    type="button"
                    onClick={() => setStudioScale(scale + 10)}
                    disabled={scale >= 150}
                    className="p-1 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-40"
                    title={t('studio.action.zoomIn')}
                  >
                    <IconZoomIn size={12} />
                  </button>
                </div>

                <div className="h-3 w-px bg-zv-line" />

                <span className="truncate">
                  {viewport === 'iphone-17-pro'
                    ? t('workspace.viewport.iphone17Pro')
                    : viewport === 'ipad-air'
                      ? t('workspace.viewport.ipadAir')
                      : viewport === 'galaxy-s26-ultra'
                        ? t('studio.viewport.galaxy')
                        : t('workspace.viewport.desktop')}
                </span>

                <div className="h-3 w-px bg-zv-line" />

                <span className="flex items-center gap-1.5 text-zv-secondary">
                  <span className="size-1.5 rounded-full bg-zv-accent" />
                  <span>{t('studio.notice.directEditHint')}</span>
                </span>
              </div>
            </div>
          )}

          {/* B. CODE MODE */}
          {viewMode === 'code' && (
            <div
              ref={codeSurfaceRef}
              onClickCapture={handleCodeSurfaceClickCapture}
              className="relative flex-1 flex flex-col min-h-0 overflow-hidden"
            >
              <GhostCursorOverlay streamerState={ghostStreamer} topOffset={36} />
              <StudioCodeViewer
                content={activeTab.content}
                language={activeTab.language}
                onChange={(newContent) => updateStudioContent(activeTab.id, newContent)}
              />
              <div className="h-6 px-3 bg-zv-canvas border-t border-zv-line flex items-center justify-between text-[10.5px] text-zv-muted font-mono shrink-0">
                <div className="flex items-center gap-3">
                  <span>{activeTab.isDirty ? t('studio.status.dirty') : t('studio.status.localDraft')}</span>
                  <span>{activeTab.content.split('\n').length} {t('studio.status.lines')}</span>
                  <span>{activeTab.content.length} {t('studio.status.chars')}</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleWrapToggle}
                    className="hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    {t('studio.status.wrap')} {isWrapped ? t('studio.state.on') : t('studio.state.off')}
                  </button>
                  <span>UTF-8</span>
                </div>
              </div>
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
              <div className="h-7 px-3 bg-zv-sunken/40 border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n# ${t('studio.insert.section')}\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors font-semibold"
                  >
                    H1
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n## ${t('studio.insert.subsection')}\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors font-semibold"
                  >
                    H2
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n- ${t('studio.insert.bulletItem')}\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors"
                  >
                    • {t('studio.toolbar.list')}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n\`\`\`ts\n// ${t('studio.insert.codeSnippet')}\n\`\`\`\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors font-mono text-[10px]"
                  >
                    {'</>'}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateStudioContent(activeTab.id, `${activeTab.content}\n> ${t('studio.insert.importantQuote')}\n`)}
                    className="px-1.5 py-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors"
                  >
                    &ldquo; {t('studio.toolbar.quote')}
                  </button>
                </div>
                <span className="font-mono text-[10.5px]">{t('studio.toolbar.split')}</span>
              </div>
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

          {/* H. LOCAL DRAFT DIFF MODE */}
          {viewMode === 'diff' && (
            <div className="relative flex-1 flex flex-col min-h-0 overflow-hidden">
              <GhostCursorOverlay streamerState={ghostStreamer} topOffset={44} />
              <StudioLocalDraftDiff {...diffViewerProps} />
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
