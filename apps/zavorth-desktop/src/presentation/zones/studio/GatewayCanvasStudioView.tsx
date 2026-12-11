import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  Button,
  Menu,
  MenuItem,
  Tooltip,
  buildIframeLiveStreamHostHtml,
  buildIframeSwarmSnippet,
  useTranslator,
  type MessageKey,
  type SwarmAgentDescriptor,
} from '@zavorth/ui';
import {
  IconAlertTriangle,
  IconAppWindow,
  IconDeviceDesktop,
  IconDeviceMobile,
  IconDeviceTablet,
  IconDownload,
  IconPointer,
} from '@tabler/icons-react';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { IPC_CHANNELS } from '../../../../electron/bridge/IpcContracts';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import {
  decodeStudioDesignFormats,
  requestStudioDesignDownload,
  studioBufferToExportText,
  studioExportTitle,
  type StudioDesignExportFormat,
} from '@/core/studio/StudioDesignExport';
import { applyStudioDirectEdit } from '@/core/studio/StudioDirectEdit';
import { extractCompletedStreamBlocks } from '@/core/studio/StudioStreamHtmlParser';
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
  $studioStream,
  applyStudioStreamChunk,
  generateStudioDocument,
  loadStudioDocument,
  saveStudioDocument,
} from '@/store/studioDocument';
import { activeSessionIdStore } from '@/core/session/SessionBus';
import { chatSessionIdStore } from '@/core/gateway/GatewayStores';
import { StudioAuditPanel } from './StudioAuditPanel';
import { StudioEditorTab } from './StudioEditorTab';
import { MinimalTargetedEditPopover } from './MinimalTargetedEditPopover';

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
    el.style.outline = '1.5px solid rgba(129, 140, 248, 0.85)';
    el.style.outlineOffset = '3px';
    el.style.borderRadius = '4px';

    // Full Figma / Claude Design rich inline formatting toolbar
    const bar = document.createElement('div');
    bar.setAttribute('data-zv-inline-format-bar', 'true');
    const r = el.getBoundingClientRect();
    bar.style.cssText = [
      'position:fixed',
      'z-index:9999',
      'left:' + Math.max(8, Math.min(window.innerWidth - 360, r.left)) + 'px',
      'top:' + Math.max(8, r.top - 42) + 'px',
      'display:inline-flex',
      'align-items:center',
      'gap:2px',
      'padding:4px 6px',
      'border-radius:10px',
      'background:rgba(15,17,23,0.96)',
      'border:1px solid rgba(255,255,255,0.12)',
      'box-shadow:0 12px 32px rgba(0,0,0,0.55),inset 0 1px 0 rgba(255,255,255,0.06)',
      'backdrop-filter:blur(12px)',
      'font-family:Inter,system-ui,sans-serif',
    ].join(';');

    function mkSep() {
      const s = document.createElement('span');
      s.style.cssText = 'width:1px;height:14px;background:rgba(255,255,255,0.12);margin:0 3px;';
      return s;
    }

    function mkBtn(label, title, onDown, extraCss) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.title = title;
      b.style.cssText =
        'border:none;background:transparent;color:#e2e8f0;font-size:11px;font-weight:600;height:22px;min-width:22px;padding:0 5px;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;' +
        (extraCss || '');
      b.addEventListener('mouseenter', () => { b.style.background = 'rgba(255,255,255,0.09)'; });
      b.addEventListener('mouseleave', () => { b.style.background = 'transparent'; });
      b.addEventListener('mousedown', (ev) => { ev.preventDefault(); onDown(); });
      return b;
    }

    bar.appendChild(mkBtn('B', 'Bold', () => { el.style.fontWeight = el.style.fontWeight === '700' ? '400' : '700'; }, 'font-weight:800;'));
    bar.appendChild(mkBtn('I', 'Italic', () => { el.style.fontStyle = el.style.fontStyle === 'italic' ? 'normal' : 'italic'; }, 'font-style:italic;'));
    bar.appendChild(mkBtn('U', 'Underline', () => { el.style.textDecoration = el.style.textDecoration.includes('underline') ? 'none' : 'underline'; }, 'text-decoration:underline;'));
    bar.appendChild(mkBtn('S', 'Strikethrough', () => { el.style.textDecoration = el.style.textDecoration.includes('line-through') ? 'none' : 'line-through'; }, 'text-decoration:line-through;'));
    bar.appendChild(mkBtn('</>', 'Monospace / Code', () => { el.style.fontFamily = el.style.fontFamily.includes('monospace') ? '' : 'ui-monospace,SFMono-Regular,monospace'; }, 'font-family:monospace;font-size:10px;'));

    bar.appendChild(mkSep());

    bar.appendChild(mkBtn('A-', 'Smaller font', () => {
      const cur = parseFloat(getComputedStyle(el).fontSize) || 14;
      el.style.fontSize = Math.max(10, Math.round(cur - 2)) + 'px';
    }));
    bar.appendChild(mkBtn('A+', 'Larger font', () => {
      const cur = parseFloat(getComputedStyle(el).fontSize) || 14;
      el.style.fontSize = Math.min(48, Math.round(cur + 2)) + 'px';
    }));

    bar.appendChild(mkSep());

    ['#f8fafc', '#818cf8', '#34d399', '#fbbf24', '#f43f5e'].forEach((hex) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.title = 'Text color ' + hex;
      dot.style.cssText = 'width:13px;height:13px;border-radius:999px;border:1px solid rgba(255,255,255,0.28);background:' + hex + ';cursor:pointer;padding:0;margin:0 1px;';
      dot.addEventListener('mousedown', (ev) => { ev.preventDefault(); el.style.color = hex; });
      bar.appendChild(dot);
    });

    // Custom color picker
    const colorWrap = document.createElement('label');
    colorWrap.title = 'Custom color';
    colorWrap.style.cssText =
      'width:15px;height:15px;border-radius:999px;border:1px solid rgba(255,255,255,0.35);background:conic-gradient(#f43f5e,#fbbf24,#34d399,#60a5fa,#a855f7,#f43f5e);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;margin:0 2px;overflow:hidden;';
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = '#818cf8';
    colorInput.style.cssText = 'opacity:0;width:100%;height:100%;cursor:pointer;border:none;padding:0;';
    colorInput.addEventListener('input', (ev) => { el.style.color = ev.target.value; });
    colorWrap.appendChild(colorInput);
    bar.appendChild(colorWrap);

    bar.appendChild(mkSep());

    bar.appendChild(mkBtn('Ask', 'Targeted AI edit', () => {
      finish();
      if (window.parent && window.parent !== window) {
        const rect = el.getBoundingClientRect();
        window.parent.postMessage({
          type: 'zavorth:design:select-element',
          selector: buildSelector(el),
          label: el.tagName.toLowerCase(),
          textPreview: (el.textContent || '').trim().slice(0, 80),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        }, '*');
      }
    }, 'color:#a5b4fc;'));

    document.body.appendChild(bar);

    function finish() {
      bar.remove();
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

  document.addEventListener('dblclick', (e) => {
    if (e.target) startInlineEdit(e.target);
  }, true);
})();
</script>`;
}

function resolveStudioSwarmAgents(): readonly SwarmAgentDescriptor[] {
  const hostStyle =
    typeof window !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const resolveToken = (name: string, fallback: string): string =>
    hostStyle?.getPropertyValue(name).trim() || fallback;

  return [
    { id: 'design-layout', name: 'Layout', role: 'grid', color: resolveToken('--zv-accent', '#6366f1'), categories: ['layout'] },
    { id: 'design-type', name: 'Type', role: 'copy', color: resolveToken('--zv-danger', '#f43f5e'), categories: ['copy'] },
    { id: 'design-ui', name: 'UI Kit', role: 'ui', color: resolveToken('--zv-success', '#10b981'), categories: ['ui'] },
    { id: 'design-visual', name: 'Visuals', role: 'visual', color: resolveToken('--zv-warning', '#f59e0b'), categories: ['visual', 'code'] },
  ];
}

function injectPreviewScript(documentHtml: string, animateBuild: boolean): string {
  const wysiwyg = buildWysiwygScript();
  const swarm = buildIframeSwarmSnippet(resolveStudioSwarmAgents(), animateBuild);
  const injected = `${swarm}${wysiwyg}`;
  if (documentHtml.includes('</body>')) {
    return documentHtml.replace('</body>', `${injected}</body>`);
  }
  return `${documentHtml}${injected}`;
}

interface SelectedStudioElement {
  readonly selector: string;
  readonly label: string;
  readonly textPreview: string;
  readonly width: number;
  readonly height: number;
}

interface SwarmTelemetryState {
  readonly active: boolean;
  readonly activeAgents: number;
  readonly completed: number;
  readonly total: number;
}

export const GatewayCanvasStudioView: React.FC = () => {
  const t = useTranslator();
  const viewport = useStore($studioViewport);
  const activeTab = useStore($studioActiveTab);
  const activeSessionId = useStore(activeSessionIdStore);
  const chatSessionId = useStore(chatSessionIdStore);
  const documentState = useStore($studioDocument);
  const generationState = useStore($studioGeneration);
  const streamState = useStore($studioStream);
  const sessionId = chatSessionId || activeSessionId;

  const [notice, setNotice] = useState<StudioNotice | null>(null);
  const [exportFormats, setExportFormats] = useState<readonly StudioDesignExportFormat[]>([]);
  const [isLoadingFormats, setIsLoadingFormats] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [streamHostReady, setStreamHostReady] = useState(false);
  const [inspectMode, setInspectMode] = useState(false);
  const [selectedElement, setSelectedElement] = useState<SelectedStudioElement | null>(null);
  const [targetedEditDraft, setTargetedEditDraft] = useState('');
  const [swarmTelemetry, setSwarmTelemetry] = useState<SwarmTelemetryState>({
    active: false,
    activeAgents: 0,
    completed: 0,
    total: 0,
  });
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const streamIframeRef = useRef<HTMLIFrameElement | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSavingRef = useRef(false);

  const studioDocument = documentState.status === 'ready' ? documentState.document : null;
  const isLiveStreaming =
    streamState.status === 'streaming' && (!sessionId || streamState.sessionId === sessionId);

  useEffect(() => {
    const client = getRendererGatewayClient();
    if (!client || typeof client.on !== 'function') return;
    return client.on('canvas.document.chunk', (payload) => {
      if (
        !payload ||
        typeof payload !== 'object' ||
        !('sessionId' in payload) ||
        typeof payload.sessionId !== 'string' ||
        !('accumulated' in payload) ||
        typeof payload.accumulated !== 'string' ||
        !('chunkIndex' in payload) ||
        typeof payload.chunkIndex !== 'number' ||
        !('done' in payload) ||
        typeof payload.done !== 'boolean'
      ) {
        return;
      }
      if (sessionId && payload.sessionId !== sessionId) return;
      applyStudioStreamChunk({
        sessionId: payload.sessionId,
        accumulated: payload.accumulated,
        chunkIndex: payload.chunkIndex,
        done: payload.done,
      });
    });
  }, [sessionId]);

  useEffect(() => {
    if (!isLiveStreaming) {
      setStreamHostReady(false);
      return;
    }
    const handleReady = (event: MessageEvent) => {
      if (!streamIframeRef.current || event.source !== streamIframeRef.current.contentWindow) return;
      if (event.data && typeof event.data === 'object' && (event.data as { type?: unknown }).type === 'zavorth:swarm:ready') {
        setStreamHostReady(true);
      }
    };
    window.addEventListener('message', handleReady);
    return () => window.removeEventListener('message', handleReady);
  }, [isLiveStreaming]);

  useEffect(() => {
    if (!isLiveStreaming || !streamHostReady || streamState.status !== 'streaming') return;
    const win = streamIframeRef.current?.contentWindow;
    if (!win) return;
    const { stylesCss, blocksHtml } = extractCompletedStreamBlocks(streamState.accumulatedHtml);
    win.postMessage({ type: 'zavorth:swarm:stream', stylesCss, blocksHtml }, '*');
  }, [isLiveStreaming, streamHostReady, streamState]);

  useEffect(() => {
    const targetWin = (isLiveStreaming ? streamIframeRef.current : iframeRef.current)?.contentWindow;
    if (!targetWin) return;
    targetWin.postMessage({ type: 'zavorth:swarm:inspect-mode', enabled: inspectMode }, '*');
  }, [inspectMode, isLiveStreaming, streamHostReady, studioDocument]);

  useEffect(() => {
    const handleSwarmEvents = (event: MessageEvent) => {
      const fromStream = streamIframeRef.current && event.source === streamIframeRef.current.contentWindow;
      const fromDoc = iframeRef.current && event.source === iframeRef.current.contentWindow;
      if (!fromStream && !fromDoc) return;
      if (!event.data || typeof event.data !== 'object') return;

      const data = event.data as Record<string, unknown>;
      if (data.type === 'zavorth:swarm:telemetry') {
        setSwarmTelemetry({
          active: Boolean(data.active),
          activeAgents: typeof data.activeAgents === 'number' ? data.activeAgents : 0,
          completed: typeof data.completed === 'number' ? data.completed : 0,
          total: typeof data.total === 'number' ? data.total : 0,
        });
        return;
      }

      if (data.type === 'zavorth:design:select-element' && typeof data.selector === 'string') {
        setSelectedElement({
          selector: data.selector,
          label: typeof data.label === 'string' ? data.label : 'Component',
          textPreview: typeof data.textPreview === 'string' ? data.textPreview : '',
          width: typeof data.width === 'number' ? data.width : 0,
          height: typeof data.height === 'number' ? data.height : 0,
        });
      }
    };

    window.addEventListener('message', handleSwarmEvents);
    return () => window.removeEventListener('message', handleSwarmEvents);
  }, []);

  const liveStreamHostHtml = useMemo(
    () => (isLiveStreaming ? buildIframeLiveStreamHostHtml(resolveStudioSwarmAgents()) : ''),
    [isLiveStreaming],
  );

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

  const handleTargetedEditSubmit = useCallback(async () => {
    const instruction = targetedEditDraft.trim();
    if (!selectedElement || !instruction || !sessionId) return;
    const prompt = `Update only the element "${selectedElement.label}" (${selectedElement.selector}): ${instruction}`;
    setTargetedEditDraft('');
    setSelectedElement(null);
    setInspectMode(false);
    try {
      await generateStudioDocument({ sessionId, prompt });
    } catch (error: unknown) {
      notify(error instanceof Error ? error.message : String(error), 'danger');
    }
  }, [notify, selectedElement, sessionId, targetedEditDraft]);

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
    const handleMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      if (!event.data || typeof event.data !== 'object') return;
      if (!studioDocument || isSavingRef.current) return;
      if (generationState.status === 'running') return;

      const data = event.data as {
        type?: unknown;
        elementId?: unknown;
        selector?: unknown;
        newText?: unknown;
        previousText?: unknown;
      };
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

  const shouldAnimateFreshDoc =
    documentState.status === 'ready' && documentState.origin === 'generated';

  const iframeSrcDoc = useMemo(
    () => (studioDocument ? injectPreviewScript(studioDocument.html, shouldAnimateFreshDoc) : ''),
    [studioDocument, shouldAnimateFreshDoc],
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

  return (
    <aside
      data-testid="studio-canvas-view"
      className="flex h-full w-full select-none flex-col bg-zv-canvas text-zv-primary"
    >
      {/* Unified Single-Row Claude-Design-Style Toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-zv-line/65 px-3">
        <div
          role="tablist"
          aria-label={t('common.studio')}
          className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5 text-[11.5px]"
        >
          {STUDIO_TABS.map(({ id, labelKey }) => (
            <button
              key={id}
              type="button"
              role="tab"
              data-testid={`studio-tab-${id}`}
              aria-selected={activeTab === id}
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition-all cursor-pointer',
                activeTab === id
                  ? 'bg-zv-canvas text-zv-primary shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary',
              )}
              onClick={() => $studioActiveTab.set(id)}
            >
              {t(labelKey)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <Tooltip label={inspectMode ? 'Exit Inspect' : 'Inspect & Edit'}>
            <button
              type="button"
              data-testid="studio-inspect-toggle"
              aria-label="Inspect & Edit"
              aria-pressed={inspectMode}
              className={cn(
                'inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors cursor-pointer',
                inspectMode
                  ? 'bg-zv-accent/18 text-zv-accent ring-1 ring-zv-accent/40'
                  : 'text-zv-muted hover:bg-zv-sunken/80 hover:text-zv-primary',
              )}
              onClick={() => {
                setInspectMode((prev) => {
                  const next = !prev;
                  if (!next) setSelectedElement(null);
                  return next;
                });
              }}
            >
              <IconPointer size={14} stroke={1.75} />
            </button>
          </Tooltip>

          <div className="inline-flex items-center gap-0.5 rounded-lg bg-zv-sunken/80 p-0.5">
            {VIEWPORT_OPTIONS.map(({ device, labelKey, Icon }) => (
              <Tooltip key={device} label={t(labelKey)}>
                <button
                  type="button"
                  aria-label={t(labelKey)}
                  aria-pressed={viewport === device}
                  className={cn(
                    'inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors cursor-pointer',
                    viewport === device
                      ? 'bg-zv-canvas text-zv-primary shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary',
                  )}
                  onClick={() => $studioViewport.set(device)}
                >
                  <Icon size={14} stroke={1.75} />
                </button>
              </Tooltip>
            ))}
          </div>

          <Tooltip label="Open as Standalone App">
            <button
              type="button"
              data-testid="studio-launch-app-btn"
              disabled={!studioDocument}
              aria-label="Open as Standalone App"
              onClick={() => {
                if (!studioDocument) return;
                void desktopBridge
                  .sendIpc<{ ok?: boolean; error?: string }>(IPC_CHANNELS.STUDIO_LAUNCH_STANDALONE_APP, {
                    title: studioDocument.fileName.replace(/\.html$/i, ''),
                    html: studioDocument.html,
                  })
                  .then((res) => {
                    if (res?.ok) {
                      notify('Launched as standalone Zavorth App window.', 'success');
                    } else {
                      notify(res?.error || 'Standalone App window requires Electron runtime.', 'info');
                    }
                  })
                  .catch((err: unknown) => {
                    notify(err instanceof Error ? err.message : String(err), 'danger');
                  });
              }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-sunken/80 hover:text-zv-primary disabled:opacity-35 cursor-pointer"
            >
              <IconAppWindow size={14} stroke={1.75} />
            </button>
          </Tooltip>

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
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-sunken/80 hover:text-zv-primary cursor-pointer"
              >
                <IconDownload size={14} stroke={1.75} />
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
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={cn(
            'flex shrink-0 items-center gap-1.5 border-b px-3 py-1 text-[11px]',
            notice.tone === 'success' && 'border-zv-line bg-zv-raised text-zv-success',
            notice.tone === 'danger' && 'border-zv-line bg-zv-raised text-zv-danger',
            notice.tone === 'info' && 'border-zv-line bg-zv-raised text-zv-secondary',
          )}
        >
          <span className="inline-block size-1.5 rounded-full bg-current" />
          {notice.message}
        </div>
      )}

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-4"
        style={{
          backgroundColor: 'var(--zv-alias-surface-sunken)',
          backgroundImage: 'radial-gradient(color-mix(in srgb, var(--zv-alias-text-muted) 18%, transparent) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      >
        {activeTab === 'preview' && (
          <>
            {documentState.status === 'loading' && (
              <p role="status" className="text-xs text-zv-muted">
                {t('studio.document.loading')}
              </p>
            )}

            {documentState.status === 'error' && (
              <div role="alert" className="flex max-w-sm flex-col items-center gap-3.5 text-center">
                <span
                  aria-hidden="true"
                  className="flex size-9 items-center justify-center rounded-full border border-zv-line bg-zv-raised text-zv-warning"
                >
                  <IconAlertTriangle size={17} stroke={1.6} />
                </span>
                <div className="flex flex-col items-center gap-2 px-4">
                  <h2 className="m-0 text-[15px] font-semibold tracking-tight text-zv-primary">
                    {t('studio.document.errorTitle')}
                  </h2>
                  <p className="m-0 text-[12px] leading-relaxed text-zv-muted">
                    {t('studio.document.errorHint')}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void loadStudioDocument(sessionId);
                  }}
                >
                  {t('studio.document.retry')}
                </Button>
              </div>
            )}

            {!isLiveStreaming && (documentState.status === 'idle' || documentState.status === 'empty') && (
              <div className="flex max-w-sm flex-col items-center text-center gap-2.5 px-4">
                <h2 className="m-0 text-[15px] font-semibold tracking-tight text-zv-primary">
                  {t('studio.empty.title')}
                </h2>
                <p className="m-0 text-[12px] leading-relaxed text-zv-muted">
                  {t('studio.empty.description')}
                </p>
              </div>
            )}

            {isLiveStreaming && (
              <div
                className={cn(
                  'overflow-hidden border border-zv-line/80 shadow-xl transition-all duration-200',
                  viewport === 'iphone-17-pro' && 'h-[640px] w-[340px] rounded-[36px] bg-black p-2.5',
                  viewport === 'ipad-air' && 'h-[640px] w-[520px] rounded-[24px] bg-black p-2',
                  viewport === 'desktop' && 'h-full w-full rounded-xl bg-zv-canvas',
                )}
              >
                <iframe
                  ref={streamIframeRef}
                  title={t('studio.preview.title')}
                  srcDoc={liveStreamHostHtml}
                  sandbox="allow-scripts"
                  className={cn(
                    'h-full w-full border-none bg-zv-canvas',
                    viewport === 'iphone-17-pro' && 'rounded-[26px]',
                    viewport === 'ipad-air' && 'rounded-[16px]',
                    viewport === 'desktop' && 'rounded-none',
                  )}
                />
              </div>
            )}

            {!isLiveStreaming && studioDocument && (
              <div
                className={cn(
                  'overflow-hidden border border-zv-line/80 shadow-xl transition-all duration-200',
                  viewport === 'iphone-17-pro' && 'h-[640px] w-[340px] rounded-[36px] bg-black p-2.5',
                  viewport === 'ipad-air' && 'h-[640px] w-[520px] rounded-[24px] bg-black p-2',
                  viewport === 'desktop' && 'h-full w-full rounded-xl bg-zv-canvas',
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
                    'h-full w-full border-none bg-zv-canvas',
                    viewport === 'iphone-17-pro' && 'rounded-[26px]',
                    viewport === 'ipad-air' && 'rounded-[16px]',
                    viewport === 'desktop' && 'rounded-none',
                  )}
                />
              </div>
            )}

            {selectedElement && (
              <MinimalTargetedEditPopover
                value={targetedEditDraft}
                placeholder={`Refine ${selectedElement.label.toLowerCase()}...`}
                onChange={setTargetedEditDraft}
                onSubmit={() => {
                  void handleTargetedEditSubmit();
                }}
                onDismiss={() => setSelectedElement(null)}
                onVoiceError={(msg) => notify(msg, 'danger')}
              />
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

      <div className="flex h-7 shrink-0 items-center justify-between gap-3 border-t border-zv-line/65 px-3 font-mono text-[10px] text-zv-muted">
        {swarmTelemetry.active ? (
          <span
            data-testid="studio-swarm-telemetry"
            className="inline-flex items-center gap-1.5 text-zv-primary"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>
              {swarmTelemetry.activeAgents > 0 ? `${swarmTelemetry.activeAgents} active` : 'Syncing'}
              {swarmTelemetry.total > 0 ? ` · ${swarmTelemetry.completed}/${swarmTelemetry.total}` : ''}
            </span>
          </span>
        ) : studioDocument ? (
          <span className="truncate">{t('studio.footer.hint')}</span>
        ) : null}
        <span className="shrink-0 truncate max-w-[55%]">
          {studioDocument
            ? `${studioDocument.fileName} · ${t('studio.status.localPreview')}`
            : t('studio.status.noDocument')}
        </span>
      </div>
    </aside>
  );
};
