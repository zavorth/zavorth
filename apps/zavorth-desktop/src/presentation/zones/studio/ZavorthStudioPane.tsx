import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  IconCode,
  IconFileText,
  IconEye,
  IconGitCompare,
  IconDeviceMobile,
  IconDeviceTablet,
  IconDeviceDesktop,
  IconDeviceFloppy,
  IconRotateClockwise,
  IconDownload,
  IconCheck,
  IconPlus,
  IconX,
  IconCopy,
  IconZoomIn,
  IconZoomOut,
} from '@tabler/icons-react';
import {
  $studioOpenTabs,
  $studioActiveTabId,
  $studioViewMode,
  $studioViewport,
  $studioLastEditNotice,
  $studioScale,
  selectStudioTab,
  closeStudioTab,
  updateStudioContent,
  rollbackStudioTab,
  applyDirectEdit,
  createNewStudioFile,
  setStudioNotice,
  setStudioScale,
} from '@/core/studio/StudioStore';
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

type StudioExportFormatsStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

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
  const viewMode = useStore($studioViewMode);
  const viewport = useStore($studioViewport);
  const lastEditNotice = useStore($studioLastEditNotice);
  const scale = useStore($studioScale);
  const [canvasPointer, setCanvasPointer] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isCanvasPointerActive, setIsCanvasPointerActive] = useState(false);

  const [copied, setCopied] = useState(false);
  const [copyPending, setCopyPending] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isWrapped, setIsWrapped] = useState(true);
  const [exportFormats, setExportFormats] = useState<readonly StudioDesignExportFormat[]>([]);
  const [exportFormatsStatus, setExportFormatsStatus] = useState<StudioExportFormatsStatus>('idle');
  const [exportFormatsError, setExportFormatsError] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);

  const exportRef = useRef<HTMLDivElement | null>(null);
  const exportRequestGeneration = useRef(0);
  const copyOperationRef = useRef(0);
  const copyPendingRef = useRef(false);
  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeTab = useMemo(() => {
    return tabs.find((t) => t.id === activeTabId) || tabs[0];
  }, [tabs, activeTabId]);

  const noticeText = useMemo(() => {
    if (!lastEditNotice) return null;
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

  // Close export dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    if (isExportMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isExportMenuOpen]);

  useEffect(() => {
    if (isExportMenuOpen) {
      void loadExportFormats();
    }
  }, [isExportMenuOpen, loadExportFormats]);

  // Handle direct-edit messages from preview iframe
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

  const isVisualFile = activeTab.language === 'html' || activeTab.language === 'svg';
  const isDocFile = activeTab.language === 'markdown';

  return (
    <div className="flex-1 flex flex-col h-full bg-zv-canvas overflow-hidden select-none text-[12px]">
      {/* ===================================================================== */}
      {/* 1. CLAUDE DESIGN STYLE SLEEK HEADER                                   */}
      {/* ===================================================================== */}
      <header className="h-11 px-3 bg-zv-canvas border-b border-zv-line flex items-center justify-between shrink-0 z-20">
        {/* Left: Studio Branding Mark + File Crumb + Stage */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 font-semibold text-[13px] text-zv-primary tracking-tight shrink-0">
            <span className="size-2 rounded-full bg-zv-success-solid animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.6)]" />
            <span>Zavorth Studio</span>
          </div>

          <span className="text-zv-disabled text-[11px] shrink-0">/</span>

          <div className="flex items-center gap-1.5 min-w-0 bg-zv-raised/70 px-2 py-0.5 rounded-md border border-zv-line">
            <FileTypeIcon fileName={activeTab.name} extension={activeTab.language} size={13} />
            <span className="font-medium text-[11.5px] text-zv-primary truncate max-w-[140px]">
              {activeTab.name}
            </span>

            {activeTab.isDirty && (
              <span
                className="size-1.5 rounded-full bg-zv-success-solid shrink-0 animate-pulse"
                title={t('studio.status.dirty')}
              />
            )}
          </div>

          <span className="rounded-full bg-zv-success-soft px-2 py-0.5 text-[9.5px] font-semibold text-zv-success border border-zv-line-success/20 uppercase tracking-wider font-mono shrink-0 hidden sm:inline-block">
            {t('studio.status.localDraft')}
          </span>
        </div>

        {/* Center: Intelligent Segmented View Mode Toggle */}
        <div className="flex items-center p-0.5 rounded-lg bg-zv-sunken border border-zv-line text-[11px] font-medium">
          {isVisualFile ? (
            <>
              <button
                type="button"
                data-testid="studio-mode-canvas"
                onClick={() => $studioViewMode.set('canvas')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  viewMode === 'canvas'
                    ? 'bg-zv-raised text-zv-primary font-semibold shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                <IconEye size={12} />
                <span>{t('team.preview')}</span>
              </button>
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
                <span>{t('studio.mode.diff')}</span>
              </button>
            </>
          ) : isDocFile ? (
            <>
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
                <span>{t('team.preview')}</span>
              </button>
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
            </>
          ) : (
            <>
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
                <span>{t('studio.mode.diff')}</span>
              </button>
            </>
          )}
        </div>

        {/* Right: Viewport Switcher + Copy + Export + Save */}
        <div className="flex items-center gap-1 shrink-0">
          {viewMode === 'canvas' && (
            <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded-md border border-zv-line mr-1">
              <button
                type="button"
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'iphone-17-pro' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                }`}
                onClick={() => $studioViewport.set('iphone-17-pro')}
                title={t('studio.viewport.mobile')}
              >
                <IconDeviceMobile size={13} />
              </button>
              <button
                type="button"
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'ipad-air' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                }`}
                onClick={() => $studioViewport.set('ipad-air')}
                title={t('studio.viewport.tablet')}
              >
                <IconDeviceTablet size={13} />
              </button>
              <button
                type="button"
                className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                  viewport === 'desktop' ? 'bg-zv-raised text-zv-primary shadow-xs' : 'text-zv-muted hover:text-zv-primary'
                }`}
                onClick={() => $studioViewport.set('desktop')}
                title={t('studio.viewport.desktop')}
              >
                <IconDeviceDesktop size={13} />
              </button>
            </div>
          )}

          {/* Copy Button */}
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

          {/* Disk saving is not available in this local-draft surface. */}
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

          {/* Export Menu */}
          <div className="relative" ref={exportRef}>
            <button
              type="button"
              data-testid="studio-export-menu-toggle"
              className="size-7 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              onClick={() => setIsExportMenuOpen(!isExportMenuOpen)}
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
        </div>
      </header>

      {/* ===================================================================== */}
      {/* 2. LOCAL DRAFT NOTIFICATION BANNER                                    */}
      {/* ===================================================================== */}
      {lastEditNotice && noticeText && (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-testid="studio-notice"
          className={`h-7 px-3 border-b flex items-center justify-between text-[11px] font-mono animate-in slide-in-from-top-1 duration-200 shrink-0 ${
            lastEditNotice.tone === 'error'
              ? 'bg-zv-danger-soft border-zv-line-danger/20 text-zv-danger'
              : lastEditNotice.tone === 'info'
              ? 'bg-zv-info-soft border-zv-line-info/20 text-zv-info'
              : 'bg-zv-success-soft border-zv-line-success/20 text-zv-success'
          }`}
        >
          <div className="flex items-center gap-2">
            <span
              className={`size-1.5 rounded-full animate-pulse ${
                lastEditNotice.tone === 'error'
                  ? 'bg-zv-danger-solid'
                  : lastEditNotice.tone === 'info'
                  ? 'bg-zv-info-solid'
                  : 'bg-zv-success-solid'
              }`}
            />
            <span>{noticeText}</span>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. MULTI-TAB STRIP                                                    */}
      {/* ===================================================================== */}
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
                <span
                  className="size-1.5 rounded-full bg-zv-success-solid shrink-0"
                  title={t('studio.status.dirty')}
                />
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
          title={t('studio.action.newDocument')}
        >
          <IconPlus size={12} />
        </button>
      </div>

      {/* ===================================================================== */}
      {/* 4. WORKBENCH BODY: COLLAPSIBLE FILE EXPLORER + ACTIVE STUDIO SURFACE */}
      {/* ===================================================================== */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Main Studio Viewport */}
        <div className="flex-1 flex flex-col min-w-0 bg-zv-canvas overflow-hidden relative">
          {/* ================================================================= */}
          {/* MODE: CANVAS (Preview / Living Surface in Device Viewport)        */}
          {/* ================================================================= */}
          {viewMode === 'canvas' && (
            <div
              className="relative flex-1 min-h-0 overflow-auto flex flex-col items-center justify-center p-6 bg-zv-code select-none"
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
                    ? 'w-[340px] h-[640px] rounded-[42px] bg-black border-[4px] border-zinc-800 p-3 shadow-[0_30px_70px_-15px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.08)]'
                    : viewport === 'ipad-air'
                    ? 'w-[520px] h-[640px] rounded-[26px] bg-black border-[4px] border-zinc-800 p-2.5 shadow-[0_30px_70px_-15px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.08)]'
                    : 'w-full h-full rounded-xl bg-black border border-white/10 shadow-zv-lg'
                }`}
                style={{
                  transform: `scale(${scale / 100})`,
                  transformOrigin: 'center center',
                }}
              >
                {/* Dynamic Island Header for iPhone */}
                {viewport === 'iphone-17-pro' && (
                  <div className="relative mb-2 flex h-5 items-center justify-center shrink-0">
                    <div className="h-4 w-24 rounded-full bg-zinc-900 border border-zinc-700/60 flex items-center justify-end px-2">
                      <div className="size-2 rounded-full bg-zv-violet-soft border border-zv-line-violet/40" />
                    </div>
                  </div>
                )}

                {/* Browser Chrome Header for Desktop */}
                {viewport === 'desktop' && (
                  <div className="h-7 px-3 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-[11px] text-zinc-400 font-mono shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full bg-zv-danger/80" />
                      <span className="size-2 rounded-full bg-zv-warning/80" />
                      <span className="size-2 rounded-full bg-zv-success/80" />
                    </div>
                    <div className="px-3 py-0.5 rounded bg-zinc-800/80 text-[10px] text-zinc-300 border border-zinc-700/50">
                      {t('studio.status.localPreview')} · {activeTab.name}
                    </div>
                    <span className="text-[10px] text-zv-success">
                      {t('studio.status.localPreview')}
                    </span>
                  </div>
                )}

                {/* Sandboxed Live Preview Iframe */}
                <iframe
                  title={`Zavorth Studio ${t('studio.status.localPreview')}`}
                  srcDoc={iframeSrcDoc}
                  sandbox="allow-scripts allow-same-origin"
                  className={`flex-1 w-full bg-zv-canvas border-none ${
                    viewport === 'iphone-17-pro'
                      ? 'rounded-[28px]'
                      : viewport === 'ipad-air'
                      ? 'rounded-[16px]'
                      : 'rounded-b-xl'
                  }`}
                />
              </div>

              {/* Floating Bottom Canvas Utility Pill */}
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
                    : t('workspace.viewport.desktop')}
                </span>

                <div className="h-3 w-px bg-zv-line" />

                <div className="flex items-center gap-1.5 text-zv-success font-medium">
                  <span className="size-1.5 rounded-full bg-zv-success-solid animate-pulse" />
                  <span>{t('studio.notice.directEditHint')}</span>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE: CODE (Buffer with Gutter & Live Syntax Viewer)              */}
          {/* ================================================================= */}
          {viewMode === 'code' && (
            <div className="flex-1 flex flex-col overflow-hidden bg-zv-code font-mono text-[11.5px] leading-relaxed">
              <div className="flex-1 flex min-h-0 overflow-auto">
                {/* Line numbers gutter */}
                <div className="w-10 py-3 pr-2.5 pl-2 select-none text-zv-disabled text-right border-r border-zv-line/40 bg-zv-canvas/40 shrink-0 font-mono text-[11px]">
                  {activeTab.content.split('\n').map((_, idx) => (
                    <div key={idx} className="h-5 leading-5">{idx + 1}</div>
                  ))}
                </div>

                {/* Editable Code Buffer */}
                <textarea
                  value={activeTab.content}
                  onChange={(e) => updateStudioContent(activeTab.id, e.target.value)}
                  wrap={isWrapped ? 'soft' : 'off'}
                  className="flex-1 h-full p-3 bg-transparent text-zv-secondary resize-none outline-none font-mono text-[11.5px] leading-5 scrollbar-thin scrollbar-thumb-zv-scrollbar"
                  spellCheck={false}
                />
              </div>

              {/* Status bar */}
              <div className="h-6 px-3 bg-zv-canvas border-t border-zv-line flex items-center justify-between text-[10.5px] text-zv-muted font-mono shrink-0">
                <div className="flex items-center gap-3">
                  <span className="uppercase text-zv-accent">{activeTab.language}</span>
                  <span>{activeTab.content.split('\n').length} {t('studio.status.lines')}</span>
                  <span>{activeTab.content.length} {t('studio.status.chars')}</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsWrapped(!isWrapped)}
                    className="hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    {t('studio.status.wrap')} {isWrapped ? t('studio.state.on') : t('studio.state.off')}
                  </button>
                  <span>UTF-8</span>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE: DOCUMENT (Split Markdown Source & Editorial View)           */}
          {/* ================================================================= */}
          {viewMode === 'document' && (
            <div className="flex-1 flex flex-col overflow-hidden bg-zv-canvas">
              {/* Document Toolbar */}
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

              {/* Split Body */}
              <div className="flex-1 flex min-h-0 overflow-hidden divide-x divide-zv-line">
                {/* Left: Markdown Source Editor */}
                <div className="flex-1 flex flex-col p-3 overflow-auto bg-zv-code">
                  <textarea
                    value={activeTab.content}
                    onChange={(e) => updateStudioContent(activeTab.id, e.target.value)}
                    className="flex-1 w-full bg-transparent text-zv-primary resize-none outline-none font-mono text-[11.5px] leading-relaxed scrollbar-thin"
                    spellCheck={false}
                  />
                </div>

                {/* Right: Editorial Formatted Document View */}
                <div className="flex-1 p-6 overflow-y-auto bg-zv-canvas font-sans leading-relaxed text-zv-primary select-text">
                  <div className="max-w-xl mx-auto space-y-4">
                    {activeTab.content.split('\n\n').map((block, idx) => {
                      const trimmed = block.trim();
                      if (trimmed.startsWith('# ')) {
                        return <h1 key={idx} className="text-[20px] font-bold text-zv-primary border-b border-zv-line pb-2">{trimmed.slice(2)}</h1>;
                      }
                      if (trimmed.startsWith('## ')) {
                        return <h2 key={idx} className="text-[16px] font-semibold text-zv-primary mt-4">{trimmed.slice(3)}</h2>;
                      }
                      if (trimmed.startsWith('### ')) {
                        return <h3 key={idx} className="text-[13px] font-semibold text-zv-secondary mt-3">{trimmed.slice(4)}</h3>;
                      }
                      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                        return (
                          <ul key={idx} className="list-disc pl-5 space-y-1 text-[12.5px] text-zv-secondary">
                            {trimmed.split('\n').map((item, itemIdx) => (
                              <li key={itemIdx}>{item.replace(/^[-*]\s+/, '')}</li>
                            ))}
                          </ul>
                        );
                      }
                      if (trimmed.startsWith('> ')) {
                        return (
                          <blockquote key={idx} className="border-l-2 border-zv-accent pl-3 italic text-zv-muted text-[12.5px]">
                            {trimmed.slice(2)}
                          </blockquote>
                        );
                      }
                      return <p key={idx} className="text-[12.5px] text-zv-secondary leading-relaxed">{trimmed}</p>;
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* MODE: LOCAL DRAFT DIFF                                             */}
          {/* ================================================================= */}
          {viewMode === 'diff' && (
            <div className="flex-1 p-6 overflow-y-auto bg-zv-canvas flex flex-col gap-5">
              <div className="p-5 rounded-2xl border border-zv-line bg-zv-raised shadow-zv-sm flex items-center gap-4">
                <div className="size-10 rounded-xl bg-zv-info-soft border border-zv-line-info/20 flex items-center justify-center text-zv-info shrink-0">
                  <IconGitCompare size={18} />
                </div>
                <div>
                  <h3 className="text-[14px] font-semibold text-zv-primary">
                    {t('studio.diff.title')}
                  </h3>
                  <p className="text-[11.5px] text-zv-muted mt-0.5 leading-relaxed">
                    {t('studio.diff.description')}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-zv-line bg-zv-raised overflow-hidden">
                <div className="h-9 px-4 bg-zv-sunken/40 border-b border-zv-line flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-zv-primary">
                    {t('studio.diff.title')}
                  </span>
                  <button
                    type="button"
                    onClick={() => rollbackStudioTab(activeTab.id)}
                    disabled={!activeTab.isDirty}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-medium transition-colors ${
                      activeTab.isDirty
                        ? 'bg-zv-danger-soft text-zv-danger border border-zv-line-danger/20 hover:bg-zv-danger/20 cursor-pointer'
                        : 'text-zv-disabled border border-transparent opacity-40 cursor-default'
                    }`}
                  >
                    <IconRotateClockwise size={11} />
                    <span>{t('studio.diff.rollback')}</span>
                  </button>
                </div>

                {activeTab.isDirty ? (
                  <div className="p-4 bg-zv-code font-mono text-[11px] leading-relaxed overflow-x-auto space-y-3">
                    <div>
                      <div className="text-zv-danger bg-zv-danger-soft -mx-4 px-4 py-0.5">
                        - {t('studio.diff.baseline')}
                      </div>
                      <pre className="whitespace-pre-wrap break-words px-4 py-2 text-zv-secondary">
                        {activeTab.originalContent}
                      </pre>
                    </div>
                    <div>
                      <div className="text-zv-success bg-zv-success-soft -mx-4 px-4 py-0.5">
                        + {t('studio.diff.current')}
                      </div>
                      <pre className="whitespace-pre-wrap break-words px-4 py-2 text-zv-secondary">
                        {activeTab.content}
                      </pre>
                    </div>
                  </div>
                ) : (
                  <div className="p-6 text-center text-[12px] text-zv-muted font-mono bg-zv-canvas/40">
                    <IconCheck size={12} className="inline-block mr-1.5 -mt-0.5" aria-hidden="true" />
                    {t('studio.diff.clean')}
                  </div>
                )}
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};
