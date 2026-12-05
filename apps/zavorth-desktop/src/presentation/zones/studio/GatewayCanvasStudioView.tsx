import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  Button,
  Menu,
  MenuItem,
  Tooltip,
  useTranslator,
  type MessageKey,
} from '@zavorth/ui';
import {
  IconAppWindow,
  IconCrosshair,
  IconDeviceDesktop,
  IconDeviceMobile,
  IconDeviceTablet,
  IconDots,
  IconDownload,
  IconLayoutColumns,
} from '@tabler/icons-react';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { openArtifactInWindow } from '@/core/studio/openArtifactWindow';
import { setComposerQuote } from '@/core/workspace/surfaceNavigationStore';
import {
  decodeStudioDesignFormats,
  requestStudioDesignDownload,
  studioBufferToExportText,
  studioExportTitle,
  type StudioDesignExportFormat,
} from '@/core/studio/StudioDesignExport';
import { applyStudioDirectEdit } from '@/core/studio/StudioDirectEdit';
import {
  ManagedDomainPanel,
  USAGE_PANEL_DEFINITION,
} from '@/presentation/zones/settings/panels/ManagedDomainPanels';
import { cn } from '@/lib/utils';
import {
  $studioActiveTab,
  $studioViewport,
  type StudioTab,
  type StudioViewportDevice,
} from '@/store/studio';
import {
  $studioDocument,
  $studioGeneration,
  loadStudioDocument,
  saveStudioDocument,
} from '@/store/studioDocument';
import { activeSessionIdStore } from '@/core/session/SessionBus';
import { chatSessionIdStore } from '@/core/gateway/GatewayStores';
import { StudioAuditPanel } from './StudioAuditPanel';
import { StudioEditorTab } from './StudioEditorTab';
import { StudioGenerateBar } from './StudioGenerateBar';

const VIEWPORT_OPTIONS: ReadonlyArray<{
  readonly device: StudioViewportDevice;
  readonly labelKey: MessageKey;
  readonly Icon: typeof IconDeviceMobile;
}> = [
  { device: 'iphone-17-pro', labelKey: 'studio.viewport.mobile', Icon: IconDeviceMobile },
  { device: 'ipad-air', labelKey: 'studio.viewport.tablet', Icon: IconDeviceTablet },
  { device: 'desktop', labelKey: 'studio.viewport.desktop', Icon: IconDeviceDesktop },
];

const STUDIO_TABS: ReadonlyArray<{ readonly id: StudioTab; readonly labelKey: MessageKey }> = [
  { id: 'preview', labelKey: 'studio.tab.preview' },
  { id: 'editor', labelKey: 'studio.tab.editor' },
  { id: 'activity', labelKey: 'studio.tab.activity' },
  { id: 'audit', labelKey: 'studio.tab.audit' },
];

const DIRECT_EDIT_MESSAGE_TYPE = 'zavorth:design:direct-edit';
const PICKER_MODE_MESSAGE_TYPE = 'zavorth:design:picker-mode';
const PICK_ELEMENT_MESSAGE_TYPE = 'zavorth:design:pick-element';

type NoticeTone = 'info' | 'success' | 'danger';

interface StudioNotice {
  readonly message: string;
  readonly tone: NoticeTone;
}

function buildWysiwygScript(): string {
  return `<script>
(() => {
  if (window.__zvWysiwygInitialized) return;
  window.__zvWysiwygInitialized = true;

  function buildSelector(el) {
    if (!el || el === document.body) return 'body';
    if (el.id) return '#' + el.id;
    const zvId = el.getAttribute('data-zv-id');
    if (zvId) return '[data-zv-id="' + zvId + '"]';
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

    const originalText = (el.textContent || '').trim();
    const prevOutline = el.style.outline;
    const prevOutlineOffset = el.style.outlineOffset;
    const prevBorderRadius = el.style.borderRadius;

    el.contentEditable = 'true';
    el.focus();
    el.style.outline = '2px solid #6366f1';
    el.style.outlineOffset = '2px';
    el.style.borderRadius = '3px';

    function finish() {
      el.contentEditable = 'false';
      el.style.outline = prevOutline;
      el.style.outlineOffset = prevOutlineOffset;
      el.style.borderRadius = prevBorderRadius;

      cleanup();
      const updatedText = (el.textContent || '').trim();
      if (updatedText && updatedText !== originalText) {
        const payload = {
          type: '${DIRECT_EDIT_MESSAGE_TYPE}',
          elementId: el.getAttribute('data-zv-id') || null,
          selector: buildSelector(el),
          newText: updatedText,
          previousText: originalText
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
        el.textContent = originalText;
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

  let pickerActive = false;
  let hoveredEl = null;
  let prevHoverOutline = '';

  function clearHover() {
    if (hoveredEl) {
      hoveredEl.style.outline = prevHoverOutline;
      hoveredEl = null;
      prevHoverOutline = '';
    }
  }

  window.addEventListener('message', (ev) => {
    if (ev.data && ev.data.type === '${PICKER_MODE_MESSAGE_TYPE}') {
      pickerActive = Boolean(ev.data.active);
      document.documentElement.style.cursor = pickerActive ? 'crosshair' : '';
      if (!pickerActive) clearHover();
    }
  });

  document.addEventListener('mouseover', (e) => {
    if (!pickerActive || !e.target || e.target === document.body || e.target === document.documentElement) return;
    if (hoveredEl === e.target) return;
    clearHover();
    hoveredEl = e.target;
    prevHoverOutline = hoveredEl.style.outline || '';
    hoveredEl.style.outline = '2px dashed #6366f1';
  }, true);

  document.addEventListener('click', (e) => {
    if (!pickerActive || !e.target) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.target;
    const tag = el.tagName ? el.tagName.toLowerCase() : 'element';
    const text = (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 80);
    const selector = buildSelector(el);
    pickerActive = false;
    document.documentElement.style.cursor = '';
    clearHover();
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: '${PICK_ELEMENT_MESSAGE_TYPE}', tag, selector, text }, '*');
    }
  }, true);

  document.addEventListener('dblclick', (e) => {
    if (pickerActive) return;
    if (e.target) startInlineEdit(e.target);
  }, true);
})();
</script>`;
}

function injectPreviewScript(document: string): string {
  const script = buildWysiwygScript();
  if (document.includes('</body>')) {
    return document.replace('</body>', `${script}</body>`);
  }
  return `${document}${script}`;
}

export const GatewayCanvasStudioView: React.FC = () => {
  const t = useTranslator();
  const viewport = useStore($studioViewport);
  const activeTab = useStore($studioActiveTab);
  const activeSessionId = useStore(activeSessionIdStore);
  const chatSessionId = useStore(chatSessionIdStore);
  const documentState = useStore($studioDocument);
  const generationState = useStore($studioGeneration);
  const sessionId = chatSessionId || activeSessionId;

  const [notice, setNotice] = useState<StudioNotice | null>(null);
  const [exportFormats, setExportFormats] = useState<readonly StudioDesignExportFormat[]>([]);
  const [isLoadingFormats, setIsLoadingFormats] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isPickerActive, setIsPickerActive] = useState(false);
  const [isBoardMode, setIsBoardMode] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSavingRef = useRef(false);

  const studioDocument = documentState.status === 'ready' ? documentState.document : null;

  const notify = useCallback((message: string, tone: NoticeTone = 'info') => {
    if (noticeTimerRef.current !== null) {
      clearTimeout(noticeTimerRef.current);
    }
    setNotice({ message, tone });
    noticeTimerRef.current = setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, tone === 'danger' ? 6000 : 3500);
  }, []);

  useEffect(
    () => () => {
      if (noticeTimerRef.current !== null) {
        clearTimeout(noticeTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    void loadStudioDocument(sessionId);
  }, [sessionId]);

  useEffect(() => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: PICKER_MODE_MESSAGE_TYPE, active: isPickerActive },
      '*',
    );
  }, [isPickerActive]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      if (!event.data || typeof event.data !== 'object') return;
      if (!studioDocument) return;

      const data = event.data as {
        type?: unknown;
        tag?: unknown;
        text?: unknown;
        elementId?: unknown;
        selector?: unknown;
        newText?: unknown;
        previousText?: unknown;
      };
      if (data.type === PICK_ELEMENT_MESSAGE_TYPE) {
        const tag = typeof data.tag === 'string' ? data.tag : 'element';
        const selector = typeof data.selector === 'string' ? data.selector : tag;
        const snippet = typeof data.text === 'string' && data.text ? ` "${data.text}"` : '';
        setComposerQuote({
          text: `[Selected <${tag}> · ${selector}]${snippet}`,
          sourceTitle: studioDocument.fileName,
        });
        setIsPickerActive(false);
        notify(t('studio.picker.picked', { target: `<${tag}>` }), 'success');
        return;
      }
      if (isSavingRef.current || generationState.status === 'running') return;
      if (data.type !== DIRECT_EDIT_MESSAGE_TYPE) return;
      if (typeof data.newText !== 'string' || typeof data.previousText !== 'string') return;

      const newText = data.newText.trim();
      if (!newText || newText === data.previousText) return;
      const edit = applyStudioDirectEdit(studioDocument.html, {
        elementId: typeof data.elementId === 'string' && data.elementId ? data.elementId : null,
        selector: typeof data.selector === 'string' && data.selector ? data.selector : null,
        previousText: data.previousText,
        newText,
      });
      if (!edit.ok) {
        setPreviewNonce((value) => value + 1);
        notify(t('studio.notice.directEditStale'), 'danger');
        return;
      }

      isSavingRef.current = true;
      void saveStudioDocument({ sessionId: studioDocument.sessionId, html: edit.html })
        .then(() => {
          notify(t('studio.notice.directEdit', { text: newText }), 'success');
        })
        .catch((error: unknown) => {
          setPreviewNonce((value) => value + 1);
          notify(
            t('studio.notice.directEditFailed', {
              error: error instanceof Error ? error.message : String(error),
            }),
            'danger',
          );
        })
        .finally(() => {
          isSavingRef.current = false;
        });
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [generationState.status, notify, studioDocument, t]);

  const iframeSrcDoc = useMemo(
    () => (studioDocument ? injectPreviewScript(studioDocument.html) : ''),
    [studioDocument],
  );

  const loadExportFormats = useCallback(async () => {
    const client = getRendererGatewayClient();
    if (!client) {
      setExportFormats([]);
      notify(t('studio.notice.exportUnavailable'), 'danger');
      return;
    }

    setIsLoadingFormats(true);
    try {
      const payload = await client.listDesignFormats();
      const decoded = decodeStudioDesignFormats(payload);
      if (!decoded.ok) {
        setExportFormats([]);
        notify(t('studio.notice.exportUnavailableDetail', { error: decoded.error }), 'danger');
        return;
      }
      setExportFormats(decoded.formats);
    } catch (error: unknown) {
      setExportFormats([]);
      notify(
        t('studio.notice.exportUnavailableDetail', {
          error: error instanceof Error ? error.message : String(error),
        }),
        'danger',
      );
    } finally {
      setIsLoadingFormats(false);
    }
  }, [notify, t]);

  const handleExport = useCallback(
    async (format: string) => {
      if (isExporting) return;
      const client = getRendererGatewayClient();
      if (!client) {
        notify(t('studio.notice.exportUnavailable'), 'danger');
        return;
      }

      if (!studioDocument) {
        notify(t('studio.error.emptyDraft'), 'danger');
        return;
      }
      const markdownText = studioBufferToExportText(studioDocument.html, 'html');
      if (!markdownText.trim()) {
        notify(t('studio.error.emptyDraft'), 'danger');
        return;
      }
      const title = studioDocument.fileName.toLowerCase() === 'index.html'
        ? t('studio.export.title')
        : studioExportTitle(studioDocument.fileName);

      setIsExporting(true);
      notify(t('studio.export.running'));
      try {
        const resolution = await requestStudioDesignDownload(
          client,
          {
            format,
            title,
            markdownText,
          },
          exportFormats,
        );
        if (!resolution.ok) {
          notify(t('studio.notice.exportFailed', { error: resolution.error }), 'danger');
          return;
        }
        notify(
          t('studio.notice.exported', {
            name: resolution.fileName,
            size: Math.max(1, Math.round(resolution.byteLength / 1024)),
          }),
          'success',
        );
      } finally {
        setIsExporting(false);
      }
    },
    [exportFormats, isExporting, notify, studioDocument, t],
  );

  const hasWorkspaceContent =
    Boolean(studioDocument) ||
    documentState.status === 'loading' ||
    documentState.status === 'error' ||
    activeTab !== 'preview';

  return (
    <aside
      data-testid="studio-canvas-view"
      className="flex h-full w-full select-none flex-col bg-zv-canvas text-zv-primary"
    >
      {hasWorkspaceContent && (
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-zv-line/70 px-3">
          <div className="flex items-center gap-1.5">
            <div
              role="tablist"
              aria-label={t('common.studio')}
              className="inline-flex items-center rounded-lg border border-zv-line/60 bg-zv-sunken/80 p-0.5"
            >
              {STUDIO_TABS.slice(0, 2).map(({ id, labelKey }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  data-testid={`studio-tab-${id}`}
                  aria-selected={activeTab === id}
                  className={cn(
                    'rounded-md px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                    activeTab === id
                      ? 'bg-zv-raised text-zv-primary shadow-sm'
                      : 'text-zv-muted hover:text-zv-primary',
                  )}
                  onClick={() => $studioActiveTab.set(id)}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>

            <Menu
              align="start"
              trigger={(props) => (
                <button
                  {...props}
                  type="button"
                  aria-label={t('common.studio')}
                  className={cn(
                    'size-6 rounded-md flex items-center justify-center transition-colors cursor-pointer',
                    activeTab === 'activity' || activeTab === 'audit'
                      ? 'bg-zv-hover text-zv-primary'
                      : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary',
                  )}
                >
                  <IconDots size={14} />
                </button>
              )}
            >
              {STUDIO_TABS.slice(2).map(({ id, labelKey }) => (
                <MenuItem key={id} onSelect={() => $studioActiveTab.set(id)}>
                  {t(labelKey)}
                </MenuItem>
              ))}
            </Menu>
          </div>

          <div className="flex items-center gap-1">
            {activeTab === 'preview' && studioDocument && (
              <>
                <Tooltip label={t('studio.picker.toggle')}>
                  <button
                    type="button"
                    data-testid="studio-picker-btn"
                    aria-label={t('studio.picker.toggle')}
                    aria-pressed={isPickerActive}
                    className={cn(
                      'size-6 rounded-md flex items-center justify-center transition-colors cursor-pointer',
                      isPickerActive
                        ? 'bg-zv-accent text-white shadow-sm'
                        : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary',
                    )}
                    onClick={() => {
                      setIsBoardMode(false);
                      setIsPickerActive((v) => !v);
                    }}
                  >
                    <IconCrosshair size={13} />
                  </button>
                </Tooltip>

                <div className="mr-1 inline-flex items-center rounded-lg border border-zv-line/60 bg-zv-sunken/70 p-0.5">
                  {VIEWPORT_OPTIONS.map(({ device, labelKey, Icon }) => (
                    <Tooltip key={device} label={t(labelKey)}>
                      <button
                        type="button"
                        aria-label={t(labelKey)}
                        aria-pressed={!isBoardMode && viewport === device}
                        className={cn(
                          'size-6 rounded-md flex items-center justify-center transition-colors cursor-pointer',
                          !isBoardMode && viewport === device
                            ? 'bg-zv-raised text-zv-primary shadow-sm'
                            : 'text-zv-muted hover:text-zv-primary',
                        )}
                        onClick={() => {
                          setIsBoardMode(false);
                          $studioViewport.set(device);
                        }}
                      >
                        <Icon size={13} />
                      </button>
                    </Tooltip>
                  ))}
                  <Tooltip label={t('studio.board.toggle')}>
                    <button
                      type="button"
                      data-testid="studio-board-btn"
                      aria-label={t('studio.board.toggle')}
                      aria-pressed={isBoardMode}
                      className={cn(
                        'size-6 rounded-md flex items-center justify-center transition-colors cursor-pointer',
                        isBoardMode
                          ? 'bg-zv-raised text-zv-primary shadow-sm'
                          : 'text-zv-muted hover:text-zv-primary',
                      )}
                      onClick={() => {
                        setIsPickerActive(false);
                        setIsBoardMode((v) => !v);
                      }}
                    >
                      <IconLayoutColumns size={13} />
                    </button>
                  </Tooltip>
                </div>
              </>
            )}

            <Menu
              align="end"
              onOpenChange={(open) => {
                if (open && exportFormats.length === 0 && !isLoadingFormats) {
                  void loadExportFormats();
                }
              }}
              trigger={(props) => (
                <button
                  {...props}
                  type="button"
                  aria-label={t('studio.export.hint')}
                  title={t('studio.export.hint')}
                  disabled={!studioDocument}
                  className="size-6 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <IconDownload size={14} />
                </button>
              )}
            >
              {isLoadingFormats ? (
                <MenuItem disabled>{t('studio.export.loading')}</MenuItem>
              ) : exportFormats.length === 0 ? (
                <MenuItem disabled>{t('studio.export.noFormats')}</MenuItem>
              ) : (
                exportFormats.map((entry) => (
                  <MenuItem
                    key={entry.format}
                    disabled={isExporting}
                    description={entry.description}
                    onSelect={() => {
                      void handleExport(entry.format);
                    }}
                  >
                    {entry.label}
                  </MenuItem>
                ))
              )}
            </Menu>

            <Tooltip label={t('studio.openInWindow')}>
              <button
                type="button"
                data-testid="studio-open-in-window-btn"
                aria-label={t('studio.openInWindow')}
                title={t('studio.openInWindow')}
                disabled={!studioDocument?.html}
                className="size-6 rounded-md flex items-center justify-center text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                onClick={() => {
                  if (!studioDocument?.html) return;
                  const windowTitle =
                    studioDocument.fileName.toLowerCase() === 'index.html'
                      ? t('studio.export.title')
                      : studioExportTitle(studioDocument.fileName);
                  void openArtifactInWindow({
                    title: windowTitle,
                    html: studioDocument.html,
                  });
                }}
              >
                <IconAppWindow size={14} />
              </button>
            </Tooltip>
          </div>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={cn(
            'flex shrink-0 items-center gap-1.5 border-b border-zv-line/60 bg-zv-raised px-3 py-1.5 text-[11px]',
            notice.tone === 'success' && 'text-zv-success',
            notice.tone === 'danger' && 'text-zv-danger',
            notice.tone === 'info' && 'text-zv-secondary',
          )}
        >
          <span className="inline-block size-1.5 rounded-full bg-current" />
          {notice.message}
        </div>
      )}

      {Boolean(sessionId) && (activeTab === 'preview' || activeTab === 'editor') && (
        <StudioGenerateBar sessionId={sessionId} />
      )}

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto bg-zv-sunken/50 p-4">
        {activeTab === 'preview' && (
          <>
            {documentState.status === 'loading' && (
              <p role="status" className="text-xs text-zv-muted">
                {t('studio.document.loading')}
              </p>
            )}

            {documentState.status === 'error' && (
              <div role="alert" className="flex max-w-sm flex-col items-center gap-3 text-center">
                <p className="text-xs leading-relaxed text-zv-danger">
                  {t('studio.document.error', { error: documentState.error.message })}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    void loadStudioDocument(sessionId);
                  }}
                >
                  {t('studio.document.retry')}
                </Button>
              </div>
            )}

            {(documentState.status === 'idle' || documentState.status === 'empty') && (
              <div className="flex max-w-[260px] flex-col items-center text-center">
                <div className="mb-3 flex size-10 items-center justify-center rounded-xl border border-zv-line/70 bg-zv-raised/70 text-zv-muted">
                  <IconAppWindow size={18} stroke={1.6} />
                </div>
                <h2 className="text-sm font-medium text-zv-primary">
                  {t('studio.empty.title')}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-zv-muted">
                  {t('studio.empty.description')}
                </p>
              </div>
            )}

            {studioDocument && isBoardMode && (
              <div
                data-testid="studio-design-board"
                className="flex h-full w-full items-stretch gap-4 overflow-x-auto p-1"
              >
                <div className="flex shrink-0 flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-zv-muted">{t('studio.viewport.mobile')}</span>
                  <div className="h-[580px] w-[320px] overflow-hidden rounded-[28px] border border-zv-line bg-black p-2 shadow-xl">
                    <iframe
                      title={`${t('studio.preview.title')} Mobile`}
                      srcDoc={iframeSrcDoc}
                      sandbox="allow-scripts"
                      className="h-full w-full rounded-[20px] border-none bg-white"
                    />
                  </div>
                </div>
                <div className="flex min-w-[460px] flex-1 flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-zv-muted">{t('studio.viewport.desktop')}</span>
                  <div className="h-[580px] w-full overflow-hidden rounded-lg border border-zv-line bg-black shadow-xl">
                    <iframe
                      title={`${t('studio.preview.title')} Desktop`}
                      srcDoc={iframeSrcDoc}
                      sandbox="allow-scripts"
                      className="h-full w-full border-none bg-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {studioDocument && !isBoardMode && (
              <div
                className={cn(
                  'overflow-hidden border border-zv-line shadow-2xl',
                  viewport === 'iphone-17-pro' && 'h-[640px] w-[340px] rounded-[36px] bg-black p-2.5',
                  viewport === 'ipad-air' && 'h-[640px] w-[520px] rounded-[24px] bg-black p-2',
                  viewport === 'desktop' && 'h-full w-full rounded-md bg-black',
                )}
              >
                {viewport === 'iphone-17-pro' && (
                  <div className="relative mb-2 flex h-4 items-center justify-center">
                    <div className="h-3.5 w-24 rounded-full border border-zv-line bg-zv-raised" />
                  </div>
                )}

                <iframe
                  key={previewNonce}
                  ref={iframeRef}
                  title={t('studio.preview.title')}
                  srcDoc={iframeSrcDoc}
                  sandbox="allow-scripts"
                  className={cn(
                    'h-full w-full border-none bg-white',
                    viewport === 'iphone-17-pro' && 'rounded-[26px]',
                    viewport === 'ipad-air' && 'rounded-[16px]',
                    viewport === 'desktop' && 'rounded-none',
                  )}
                />
              </div>
            )}
          </>
        )}

        {activeTab === 'editor' && (
          <StudioEditorTab
            state={documentState}
            sessionId={sessionId}
            disabled={generationState.status === 'running'}
          />
        )}

        {activeTab === 'activity' && (
          <div className="h-full w-full overflow-y-auto">
            <ManagedDomainPanel definition={USAGE_PANEL_DEFINITION} />
          </div>
        )}

        {activeTab === 'audit' && <StudioAuditPanel html={studioDocument?.html ?? null} />}
      </div>

      {studioDocument && activeTab === 'preview' && (
        <div className="flex h-7 shrink-0 items-center justify-between border-t border-zv-line/60 px-3 text-[11px] text-zv-muted">
          <span>{t('studio.footer.hint')}</span>
          <span className="font-mono">{studioDocument.fileName}</span>
        </div>
      )}
    </aside>
  );
};
