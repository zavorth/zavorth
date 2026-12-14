import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { injectComposerContext } from '@/core/workspace/surfaceNavigationStore';
import {
  IconWorld,
  IconCode,
  IconLayoutSidebar,
  IconRefresh,
  IconExternalLink,
  IconArrowsMaximize,
  IconX,
  IconFolder,
  IconGitBranch,
  IconPuzzle,
  IconServer,
  IconTerminal,
  IconLayoutRows,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconActivity,
  IconTrash,
  IconFileText,
  IconBook,
  IconMessagePlus,
  IconDeviceDesktop,
  IconDeviceMobile,
  IconPin,
  IconPictureInPicture,
  IconPlayerRecord,
  IconPlayerStop,
  IconCamera,
  IconDownload,
  IconPointer,
  IconFolderOpen,
  IconCheck,
} from '@tabler/icons-react';
import { FilesPane } from './FilesPane';
import { ChangesPane } from './ChangesPane';
import { WatchesPane } from './WatchesPane';
import { BrowserReaderView } from './BrowserReaderView';
import { BrowserWatchSurface } from './BrowserWatchSurface';
import { BotScreenPane } from './BotScreenPane';
import { PreviewAnnotationOverlay } from './PreviewAnnotationOverlay';
import { PluginSlot } from '@/presentation/components/PluginSlot';
import {
  $annotationMode,
  toggleAnnotationMode,
  type AnnotateIdentity,
} from '@/core/workspace/previewOverlayStore';
import {
  createPreviewActDriver,
  createWebviewPreviewActEngine,
  createWebviewPreviewActInput,
} from '@/core/workspace/previewActDriver';
import { previewActRuntime } from '@/core/workspace/previewActEngine';
import {
  registerPreviewActTarget,
  setActivePreviewActTarget,
} from '@/core/workspace/previewActTargets';
import { SourcesRightPane } from './SourcesRightPane';
import { $watchesList } from '@/core/watches/watchesStore';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import { readScopedSetting } from '@/core/settings/ScopedSettingsStore';
import { TerminalPane } from './TerminalPane';
import { $activeRailWidgetId, $desktopWidgets } from '@/core/prism/widgetsStore';
import { PrismWidgetSurface } from './prism/PrismWidgetSurface';
import { PinnedWidgetsDashboard } from './PinnedWidgetsDashboard';
import { PrismPlaygroundGallery } from './prism/PrismPlaygroundGallery';
import { ZavorthStudioPane } from '../studio/ZavorthStudioPane';
import { openFileInStudio } from '@/core/studio/StudioStore';
import { SessionDetailsCard } from './SessionDetailsCard';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import {
  $browserTargetUrl,
  $browserNavigationNonce,
  injectComposerAttachment,
  openUrlExternally,
  useFaviconUrl,
} from '@/core/workspace/surfaceNavigationStore';
import { activeSessionIdStore, activeWorkspaceStore } from '@/core/session/SessionBus';
import { buildSmartPasteAttachment } from '@/core/composer/smartPasteAttachment';
import {
  buildAmbientFingerprint,
  registerAmbientSurfaceProvider,
  updateAmbientSurfaceIndicator,
} from '@/core/workspace/ambientPanelContext';
import {
  IPC_CHANNELS,
  type BrowserReaderResult,
  type OpenExternalResult,
} from '../../../core/contracts/IpcContracts';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';
import type { RightRailTab } from '../../../core/workspace/rightRailTab';

export type { RightRailTab } from '../../../core/workspace/rightRailTab';

export interface DevPreviewPaneProps {
  readonly activeTab?: RightRailTab;
  readonly stackedTab?: RightRailTab | null;
  readonly onTabChange?: (tab: RightRailTab) => void;
  readonly onStackedTabChange?: (tab: RightRailTab | null) => void;
  readonly onClose?: () => void;
  readonly onToggleSplit?: () => void;
  readonly onToggleExpand?: () => void;
  readonly isMaximized?: boolean;
  readonly isDraggingParent?: boolean;
  readonly isStacked?: boolean;
  readonly isSecondaryPane?: boolean;
}

function normalizeTab(
  tab: RightRailTab,
):
  | 'browser'
  | 'screen'
  | 'sources'
  | 'files'
  | 'changes'
  | 'terminal'
  | 'studio'
  | 'session'
  | 'watches'
  | 'widget' {
  if (tab === 'feed') return 'browser';
  return tab;
}

function isLocalAddress(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '0.0.0.0' ||
      parsed.hostname === '::1'
    );
  } catch {
    return (
      targetUrl.includes('localhost') ||
      targetUrl.includes('127.0.0.1') ||
      targetUrl.includes('0.0.0.0')
    );
  }
}

type BrowserConsoleLevel = 'info' | 'warn' | 'error';

interface BrowserConsoleEntry {
  readonly id: string;
  readonly level: BrowserConsoleLevel;
  readonly message: string;
  readonly source?: string;
  readonly line?: number;
}

interface WebviewConsoleMessageEvent extends Event {
  readonly level: number;
  readonly message: string;
  readonly line: number;
  readonly sourceId: string;
}

interface WebviewDidFailLoadEvent extends Event {
  readonly errorCode: number;
  readonly errorDescription: string;
  readonly validatedURL: string;
  readonly isMainFrame?: boolean;
}

interface WebviewDidNavigateEvent extends Event {
  readonly url: string;
}

interface ElectronWebviewElement extends HTMLElement {
  src: string;
  reload?: () => void;
  canGoBack?: () => boolean;
  canGoForward?: () => boolean;
  goBack?: () => void;
  goForward?: () => void;
  getURL?: () => string;
  getTitle?: () => string;
  executeJavaScript?: <T = unknown>(code: string, userGesture?: boolean) => Promise<T>;
}

const MAX_BROWSER_CONSOLE_LOGS = 200;

function mapWebviewConsoleLevel(level: number): BrowserConsoleLevel {
  if (level >= 3) return 'error';
  if (level === 2) return 'warn';
  return 'info';
}

function formatConsoleSource(sourceId: string | undefined): string | undefined {
  if (!sourceId) return undefined;
  try {
    const parsed = new URL(sourceId);
    const segment = parsed.pathname.split('/').filter(Boolean).pop();
    return segment || parsed.pathname || sourceId;
  } catch {
    return sourceId.split('/').pop() || sourceId;
  }
}

interface BrowserViewProps {
  readonly isActive: boolean;
  readonly isDraggingShield: boolean;
}

function isPrivateUrlHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return false;
  if (lower === 'localhost' || lower === '::1' || lower.endsWith('.local') || lower.endsWith('.localhost')) {
    return true;
  }
  const parts = lower.split('.').map((p) => Number(p));
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

function validatedExternalUrl(value: string): string | null {
  try {
    const parsed = new URL(value.trim());
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.username || parsed.password) {
      return null;
    }
    const allowPrivate = readScopedSetting('browser.allow_private_urls', true, { scope: 'global' });
    if (!allowPrivate && isPrivateUrlHost(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

const RealBrowserView: React.FC<BrowserViewProps> = ({ isActive, isDraggingShield }) => {
  const t = useTranslator();
  const requestedTargetUrl = useStore($browserTargetUrl);
  const requestedNavigationNonce = useStore($browserNavigationNonce);
  const [url, setUrl] = useState(() => requestedTargetUrl ?? '');
  const [activeUrl, setActiveUrl] = useState(() => requestedTargetUrl ?? '');
  const [externalError, setExternalError] = useState<MessageKey | null>(null);
  const [isOpeningExternal, setIsOpeningExternal] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [consoleLogs, setConsoleLogs] = useState<readonly BrowserConsoleEntry[]>([]);
  const [isConsoleOpen, setIsConsoleOpen] = useState(false);
  const [browserMode, setBrowserMode] = useState<'auto' | 'reader' | 'live' | 'watch'>('auto');
  const [readerData, setReaderData] = useState<BrowserReaderResult | null>(null);
  const [isLoadingReader, setIsLoadingReader] = useState(false);
  const [webviewLoadFailed, setWebviewLoadFailed] = useState(false);
  const [historyState, setHistoryState] = useState<{
    readonly entries: readonly string[];
    readonly index: number;
  }>(() => ({
    entries: requestedTargetUrl ? [requestedTargetUrl] : [],
    index: requestedTargetUrl ? 0 : -1,
  }));
  const [webviewCanGoBack, setWebviewCanGoBack] = useState(false);
  const [webviewCanGoForward, setWebviewCanGoForward] = useState(false);
  const [isAskingPage, setIsAskingPage] = useState(false);
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [isRecordingFlow, setIsRecordingFlow] = useState(false);
  const [recordedSteps, setRecordedSteps] = useState<readonly string[]>([]);
  const [isDownloadsOpen, setIsDownloadsOpen] = useState(false);
  const [browserDownloads, setBrowserDownloads] = useState<
    readonly {
      readonly id: string;
      readonly fileName: string;
      readonly url: string;
      readonly savePath: string;
      readonly receivedBytes: number;
      readonly totalBytes: number;
      readonly state: 'progressing' | 'completed' | 'cancelled' | 'interrupted';
      readonly updatedAt: number;
    }[]
  >([]);
  const [isCapturingScreenshot, setIsCapturingScreenshot] = useState(false);
  const [screenshotCapturedToast, setScreenshotCapturedToast] = useState(false);
  const activeFaviconUrl = useFaviconUrl(activeUrl);

  useEffect(() => {
    if (!isDownloadsOpen) return;
    let active = true;
    void desktopBridge
      .sendIpc<{ ok?: boolean; downloads?: typeof browserDownloads }>(IPC_CHANNELS.BROWSER_DOWNLOADS_LIST)
      .then((res) => {
        if (active && res?.ok && Array.isArray(res.downloads)) {
          setBrowserDownloads(res.downloads);
        }
      })
      .catch((err: unknown) => {
        rendererLogger.warn('[RealBrowserView] Failed to load browser downloads:', err);
      });
    return () => {
      active = false;
    };
  }, [isDownloadsOpen]);

  useEffect(() => {
    let active = true;
    const api = (
      window as unknown as {
        zavorthDesktop?: { ipcOn?: (ch: string, cb: (payload: unknown) => void) => () => void };
      }
    ).zavorthDesktop;
    if (typeof api?.ipcOn !== 'function') return undefined;
    const unsub = api.ipcOn(IPC_CHANNELS.BROWSER_DOWNLOAD_UPDATED, (payload: unknown) => {
      if (!active || !payload || typeof payload !== 'object') return;
      const rec = payload as (typeof browserDownloads)[number];
      if (!rec.id) return;
      setBrowserDownloads((prev) => [rec, ...prev.filter((d) => d.id !== rec.id)].slice(0, 30));
    });
    return () => {
      active = false;
      unsub?.();
    };
  }, []);

  const handleCaptureScreenshot = async () => {
    if (isCapturingScreenshot) return;
    setIsCapturingScreenshot(true);
    try {
      const wv = webviewRef.current as (HTMLElement & { getWebContentsId?: () => number }) | null;
      const webContentsId = typeof wv?.getWebContentsId === 'function' ? wv.getWebContentsId() : undefined;
      const bounds = wv?.getBoundingClientRect();
      const res = await desktopBridge.sendIpc<{
        ok?: boolean;
        dataUrl?: string;
        width?: number;
        height?: number;
        fileName?: string;
      }>(IPC_CHANNELS.BROWSER_CAPTURE_PAGE, {
        ...(typeof webContentsId === 'number' ? { webContentsId } : {}),
        ...(bounds && bounds.width > 0 && bounds.height > 0
          ? { rect: { x: bounds.left, y: bounds.top, width: bounds.width, height: bounds.height } }
          : {}),
      });

      const fileName = res?.fileName || `browser-screenshot-${Date.now()}.png`;
      const dataUrl = res?.dataUrl || '';
      const rawText = dataUrl
        ? `![Browser Screenshot (${activeUrl || 'preview'})](${dataUrl})`
        : `[Browser Screenshot captured from ${activeUrl || 'current page'}]`;

      injectComposerAttachment({
        attachment: {
          id: `browser-shot-${Date.now()}`,
          name: fileName,
          mimeType: 'image/png',
          kind: 'image',
          sizeBytes: dataUrl.length,
          dataUrl: dataUrl || undefined,
        },
        rawText,
        lineCount: 1,
      });

      setScreenshotCapturedToast(true);
      setTimeout(() => setScreenshotCapturedToast(false), 1800);
    } catch (err: unknown) {
      rendererLogger.warn('[RealBrowserView] Browser screenshot capture failed:', err);
    } finally {
      setIsCapturingScreenshot(false);
    }
  };

  useEffect(() => {
    if (!isRecordingFlow || !activeUrl) return;
    setRecordedSteps((prev) =>
      prev[prev.length - 1] === activeUrl ? prev : [...prev, activeUrl],
    );
  }, [isRecordingFlow, activeUrl]);

  const handleToggleRecordFlow = async () => {
    if (!isRecordingFlow) {
      setRecordedSteps(activeUrl ? [activeUrl] : []);
      setIsRecordingFlow(true);
      return;
    }
    setIsRecordingFlow(false);
    const steps = recordedSteps.length > 0 ? recordedSteps : activeUrl ? [activeUrl] : [];
    if (steps.length === 0) return;
    const summary = steps.map((u, i) => `${i + 1}. Navigate to ${u}`).join('\n');
    const built = await buildSmartPasteAttachment({
      text: `# Recorded Browser Flow\n\n${summary}\n`,
      workspacePath: activeWorkspaceStore.get()?.path,
      preferredTitle: 'Recorded Browser Flow',
      sourceUrl: steps[0],
    });
    injectComposerAttachment({
      attachment: built.attachment,
      rawText: built.rawText,
      lineCount: built.lineCount,
    });
  };
  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const logSeqRef = useRef(0);
  const isAnnotationActive = useStore($annotationMode);
  const [isPipOpen, setIsPipOpen] = useState(false);

  const resolvePreviewElementAtPoint = useCallback(
    async (clientX: number, clientY: number): Promise<AnnotateIdentity | null> => {
      const stage = previewStageRef.current;
      if (!stage) return null;
      const bounds = stage.getBoundingClientRect();
      const localX = Math.max(0, Math.round(clientX - bounds.left));
      const localY = Math.max(0, Math.round(clientY - bounds.top));

      if (desktopBridge.isElectron && webviewRef.current?.executeJavaScript) {
        const script = `(() => {
          const el = document.elementFromPoint(${localX}, ${localY});
          if (!el) return null;
          const tag = el.tagName ? el.tagName.toLowerCase() : 'element';
          const idPart = el.id ? '#' + el.id : '';
          const cls = typeof el.className === 'string' && el.className.trim()
            ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.')
            : '';
          const selector = (tag + idPart + cls).slice(0, 120);
          const elementText = (el.innerText || el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 140);
          const htmlSnippet = (el.outerHTML || '').slice(0, 240);
          const r = el.getBoundingClientRect();
          const elementBounds = {
            x: Math.round(r.left),
            y: Math.round(r.top),
            width: Math.round(r.width),
            height: Math.round(r.height),
          };
          const cs = window.getComputedStyle(el);
          const styleKeys = ['display', 'padding', 'margin', 'gap', 'fontSize', 'fontWeight', 'color', 'backgroundColor', 'borderRadius'];
          const computedStyles = {};
          for (const key of styleKeys) {
            const val = cs[key];
            if (typeof val === 'string' && val.trim() && val !== 'normal' && val !== 'rgba(0, 0, 0, 0)') {
              computedStyles[key] = val.trim();
            }
          }
          return { selector, tagName: tag, elementText, htmlSnippet, elementBounds, computedStyles };
        })()`;
        return await webviewRef.current.executeJavaScript<AnnotateIdentity | null>(script);
      }

      try {
        const doc = iframeRef.current?.contentDocument;
        const win = iframeRef.current?.contentWindow;
        const el = doc?.elementFromPoint(localX, localY);
        if (!el) return null;
        const tag = el.tagName.toLowerCase();
        const idPart = el.id ? `#${el.id}` : '';
        const cls = typeof el.className === 'string' && el.className.trim()
          ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
          : '';
        const rect = el.getBoundingClientRect();
        const computedStyles: Record<string, string> = {};
        if (win?.getComputedStyle) {
          const cs = win.getComputedStyle(el);
          const styleKeys = [
            'display',
            'padding',
            'margin',
            'gap',
            'fontSize',
            'fontWeight',
            'color',
            'backgroundColor',
            'borderRadius',
          ] as const;
          for (const key of styleKeys) {
            const val = cs[key];
            if (typeof val === 'string' && val.trim() && val !== 'normal' && val !== 'rgba(0, 0, 0, 0)') {
              computedStyles[key] = val.trim();
            }
          }
        }
        return {
          selector: `${tag}${idPart}${cls}`.slice(0, 120),
          tagName: tag,
          elementText: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 140),
          htmlSnippet: el.outerHTML.slice(0, 240),
          elementBounds: {
            x: Math.round(rect.left),
            y: Math.round(rect.top),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          },
          computedStyles,
        };
      } catch (err) {
        console.debug('[DevPreviewPane] Cross-origin iframe element inspection unavailable:', err);
        return null;
      }
    },
    [],
  );

  const captureElementCrop = useCallback(
    async (elementBounds?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }): Promise<string | undefined> => {
      if (!desktopBridge.isElectron || !elementBounds || elementBounds.width <= 0 || elementBounds.height <= 0) {
        return undefined;
      }
      const stage = previewStageRef.current;
      if (!stage) return undefined;
      try {
        const captured = await desktopBridge.sendIpc<{ ok?: boolean; dataUrl?: string }>(
          IPC_CHANNELS.BROWSER_CAPTURE_PAGE,
          {},
        );
        const dataUrl = captured?.dataUrl;
        if (!dataUrl) return undefined;
        const stageBounds = stage.getBoundingClientRect();
        const zoomFactor =
          typeof (webviewRef.current as unknown as { getZoomFactor?: () => number })?.getZoomFactor === 'function'
            ? (webviewRef.current as unknown as { getZoomFactor: () => number }).getZoomFactor() || 1
            : 1;

        return await new Promise<string | undefined>((resolve) => {
          const img = new Image();
          img.onload = () => {
            const winW = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : stageBounds.width || img.width;
            const winH = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : stageBounds.height || img.height;
            const scaleX = img.width / winW;
            const scaleY = img.height / winH;
            const cropX = Math.max(0, Math.round((stageBounds.left + elementBounds.x * zoomFactor) * scaleX));
            const cropY = Math.max(0, Math.round((stageBounds.top + elementBounds.y * zoomFactor) * scaleY));
            const cropW = Math.max(1, Math.round(elementBounds.width * zoomFactor * scaleX));
            const cropH = Math.max(1, Math.round(elementBounds.height * zoomFactor * scaleY));
            const safeX = Math.min(cropX, Math.max(0, img.width - 1));
            const safeY = Math.min(cropY, Math.max(0, img.height - 1));
            const safeW = Math.min(cropW, img.width - safeX);
            const safeH = Math.min(cropH, img.height - safeY);
            if (safeW <= 0 || safeH <= 0) {
              resolve(dataUrl);
              return;
            }
            const canvas = document.createElement('canvas');
            canvas.width = safeW;
            canvas.height = safeH;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(dataUrl);
              return;
            }
            ctx.drawImage(img, safeX, safeY, safeW, safeH, 0, 0, safeW, safeH);
            resolve(canvas.toDataURL('image/png'));
          };
          img.onerror = () => resolve(undefined);
          img.src = dataUrl;
        });
      } catch (err) {
        console.debug('[DevPreviewPane] Element crop capture unavailable:', err);
        return undefined;
      }
    },
    [],
  );

  const pushHistory = useCallback((nextUrl: string) => {
    setHistoryState((prev) => {
      const clampedIndex = Math.min(prev.index, prev.entries.length - 1);
      if (prev.entries[clampedIndex] === nextUrl) return prev;
      const nextEntries = [...prev.entries.slice(0, clampedIndex + 1), nextUrl];
      return {
        entries: nextEntries,
        index: nextEntries.length - 1,
      };
    });
  }, []);

  useEffect(() => {
    if (!requestedTargetUrl) return;
    setUrl(requestedTargetUrl);
    setActiveUrl(requestedTargetUrl);
    pushHistory(requestedTargetUrl);
    setBrowserMode('auto');
    setWebviewLoadFailed(false);
    setReloadNonce((prev) => prev + 1);
  }, [requestedTargetUrl, requestedNavigationNonce, pushHistory]);

  const appendConsoleLog = useCallback(
    (entry: Omit<BrowserConsoleEntry, 'id'>) => {
      logSeqRef.current += 1;
      const nextEntry: BrowserConsoleEntry = {
        ...entry,
        id: `log-${logSeqRef.current}`,
      };
      setConsoleLogs((prev) => [...prev.slice(-(MAX_BROWSER_CONSOLE_LOGS - 1)), nextEntry]);
    },
    [],
  );

  useEffect(() => {
    if (!isActive || !desktopBridge.isElectron) return;
    const webview = webviewRef.current;
    if (!webview) return;

    const handleConsoleMessage: EventListener = (rawEvent) => {
      const event = rawEvent as WebviewConsoleMessageEvent;
      if (typeof event.message !== 'string') return;
      appendConsoleLog({
        level: mapWebviewConsoleLevel(typeof event.level === 'number' ? event.level : 1),
        message: event.message,
        source: event.sourceId || undefined,
        line: typeof event.line === 'number' && event.line > 0 ? event.line : undefined,
      });
    };

    const handleDidFailLoad: EventListener = (rawEvent) => {
      const event = rawEvent as WebviewDidFailLoadEvent;
      // Ignore ERR_ABORTED (-3) triggered by normal navigation cancellation/redirects.
      if (event.errorCode === -3) return;
      const targetUrl = event.validatedURL || activeUrl;
      const desc = event.errorDescription || 'Failed to load URL';
      if (event.isMainFrame !== false) {
        setWebviewLoadFailed(true);
      }
      appendConsoleLog({
        level: 'error',
        message: `Load failed (${event.errorCode}): ${desc}`,
        source: targetUrl,
      });
    };

    const handleDidStartLoading: EventListener = () => {
      setWebviewLoadFailed(false);
    };

    const syncWebviewNavigation = (navigatedUrl?: string) => {
      if (navigatedUrl && navigatedUrl.trim()) {
        setUrl(navigatedUrl);
        setActiveUrl(navigatedUrl);
      }
      try {
        setWebviewCanGoBack(Boolean(webview.canGoBack?.()));
        setWebviewCanGoForward(Boolean(webview.canGoForward?.()));
      } catch {
        setWebviewCanGoBack(false);
        setWebviewCanGoForward(false);
      }
    };

    const handleDidNavigate: EventListener = (rawEvent) => {
      const event = rawEvent as WebviewDidNavigateEvent;
      syncWebviewNavigation(event.url);
    };

    webview.addEventListener('console-message', handleConsoleMessage);
    webview.addEventListener('did-fail-load', handleDidFailLoad);
    webview.addEventListener('did-start-loading', handleDidStartLoading);
    webview.addEventListener('did-navigate', handleDidNavigate);
    webview.addEventListener('did-navigate-in-page', handleDidNavigate);
    return () => {
      webview.removeEventListener('console-message', handleConsoleMessage);
      webview.removeEventListener('did-fail-load', handleDidFailLoad);
      webview.removeEventListener('did-start-loading', handleDidStartLoading);
      webview.removeEventListener('did-navigate', handleDidNavigate);
      webview.removeEventListener('did-navigate-in-page', handleDidNavigate);
    };
  }, [isActive, activeUrl, appendConsoleLog]);

  const isLocal = isLocalAddress(activeUrl);

  useEffect(() => {
    if (!isActive || !activeUrl || isLocal) {
      setReaderData(null);
      setIsLoadingReader(false);
      return;
    }
    let cancelled = false;
    setIsLoadingReader(true);
    void desktopBridge
      .fetchBrowserReader(activeUrl)
      .then((result) => {
        if (!cancelled) {
          setReaderData(result);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setReaderData(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingReader(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isActive, isLocal, activeUrl, reloadNonce]);
  const errorCount = consoleLogs.filter((entry) => entry.level === 'error').length;
  const warnCount = consoleLogs.filter((entry) => entry.level === 'warn').length;
  const issueCount = errorCount + warnCount;

  const handleNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    let target = url.trim();
    if (!target) return;
    if (!/^https?:\/\//i.test(target)) {
      target = `http://${target}`;
    }
    setUrl(target);
    setActiveUrl(target);
    pushHistory(target);
    setBrowserMode('auto');
    setWebviewLoadFailed(false);
    appendConsoleLog({
      level: 'info',
      message: `Navigated to ${target}`,
      source: target,
    });
  };

  const navigateReaderLink = (nextUrl: string) => {
    setUrl(nextUrl);
    setActiveUrl(nextUrl);
    pushHistory(nextUrl);
    setBrowserMode('auto');
    setWebviewLoadFailed(false);
  };

  const shouldRenderReader =
    !isLocal &&
    (browserMode === 'reader' ||
      (browserMode === 'auto' &&
        (desktopBridge.isElectron
          ? webviewLoadFailed
          : Boolean(readerData && (readerData.frameBlocked || !readerData.ok)))));

  const isLiveElectronWebview = desktopBridge.isElectron && !shouldRenderReader;

  useEffect(() => {
    if (!isActive || !activeUrl.trim()) return;
    const displayTitle = readerData?.title?.trim() || (() => {
      try {
        return new URL(activeUrl).hostname.replace(/^www\./, '');
      } catch {
        return activeUrl;
      }
    })();
    updateAmbientSurfaceIndicator({
      surfaceKind: 'browser',
      title: displayTitle,
      uri: activeUrl,
    });
    return registerAmbientSurfaceProvider('browser', async () => {
      let title = readerData?.title?.trim() || displayTitle;
      let uri = activeUrl;
      let fullText = readerData?.paragraphs?.join('\n\n') || readerData?.description || '';
      let excerpt = fullText.slice(0, 1200);

      if (isLiveElectronWebview && webviewRef.current?.executeJavaScript) {
        try {
          const snap = await webviewRef.current.executeJavaScript<{
            title?: string;
            url?: string;
            text?: string;
          }>(`(() => ({
            title: document.title || '',
            url: location.href || '',
            text: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 60000)
          }))()`);
          if (snap?.title) title = snap.title.trim();
          if (snap?.url) uri = snap.url.trim();
          if (snap?.text) {
            fullText = snap.text.trim();
            excerpt = fullText.slice(0, 1200);
          }
        } catch (error) { rendererLogger.debug('Keep readerData fallback when webview DOM is unavailable.', error); }
      }

      return {
        surfaceKind: 'browser',
        title,
        uri,
        excerpt,
        fullText,
        fingerprint: buildAmbientFingerprint({
          surfaceKind: 'browser',
          title,
          uri,
          excerpt,
        }),
      };
    });
  }, [isActive, activeUrl, readerData, isLiveElectronWebview]);

  // Preview-act target: the live guest page registers itself so an agent can
  // inventory and drive the page. Re-registered when the guest remounts —
  // the driver holds no stale webview across a mode or URL change.
  useEffect(() => {
    if (!isLiveElectronWebview) return;
    const webview = webviewRef.current;
    if (!webview) return;

    const surfaceId = 'preview-main';
    const engine = createWebviewPreviewActEngine(webview, previewActRuntime.toString());
    const driver = createPreviewActDriver({
      engine,
      input: createWebviewPreviewActInput(webview),
    });
    const unregister = registerPreviewActTarget({ id: surfaceId, driver });
    return () => {
      unregister();
      setActivePreviewActTarget(null);
    };
  }, [activeUrl, isLiveElectronWebview]);

  const canGoBack = isLiveElectronWebview
    ? webviewCanGoBack || historyState.index > 0
    : historyState.index > 0;
  const canGoForward = isLiveElectronWebview
    ? webviewCanGoForward || historyState.index < historyState.entries.length - 1
    : historyState.index < historyState.entries.length - 1;

  const handleGoBack = () => {
    if (isLiveElectronWebview && webviewCanGoBack && webviewRef.current?.goBack) {
      webviewRef.current.goBack();
      return;
    }
    if (historyState.index <= 0) return;
    const nextIndex = historyState.index - 1;
    const prevUrl = historyState.entries[nextIndex];
    if (!prevUrl) return;
    setHistoryState((prev) => ({ ...prev, index: nextIndex }));
    setUrl(prevUrl);
    setActiveUrl(prevUrl);
    setBrowserMode('auto');
    setWebviewLoadFailed(false);
  };

  const handleGoForward = () => {
    if (isLiveElectronWebview && webviewCanGoForward && webviewRef.current?.goForward) {
      webviewRef.current.goForward();
      return;
    }
    if (historyState.index >= historyState.entries.length - 1) return;
    const nextIndex = historyState.index + 1;
    const nextUrl = historyState.entries[nextIndex];
    if (!nextUrl) return;
    setHistoryState((prev) => ({ ...prev, index: nextIndex }));
    setUrl(nextUrl);
    setActiveUrl(nextUrl);
    setBrowserMode('auto');
    setWebviewLoadFailed(false);
  };

  const handleAskAboutPage = async () => {
    if (isAskingPage || !activeUrl.trim()) return;
    setIsAskingPage(true);
    try {
      let pageTitle = readerData?.title?.trim() || '';
      let pageUrl = activeUrl.trim();
      let excerpt = '';

      if (isLiveElectronWebview && webviewRef.current?.executeJavaScript) {
        try {
          const snapshot = await webviewRef.current.executeJavaScript<{
            title?: string;
            url?: string;
            text?: string;
          }>(`(() => ({
            title: document.title || '',
            url: location.href || '',
            text: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 900)
          }))()`);
          if (snapshot?.title) pageTitle = snapshot.title.trim();
          if (snapshot?.url) pageUrl = snapshot.url.trim();
          if (snapshot?.text) excerpt = snapshot.text.trim();
        } catch (error) { rendererLogger.debug('Fall back to reader extraction below when webview JS is unavailable.', error); }
      }

      if (!excerpt && readerData?.paragraphs?.length) {
        excerpt = readerData.paragraphs.slice(0, 3).join(' ').slice(0, 900);
      }

      if (!excerpt && !isLocal) {
        try {
          const fetched = await desktopBridge.fetchBrowserReader(pageUrl);
          if (fetched.title && !pageTitle) pageTitle = fetched.title.trim();
          if (fetched.paragraphs?.length) {
            excerpt = fetched.paragraphs.slice(0, 3).join(' ').slice(0, 900);
          } else if (fetched.description) {
            excerpt = fetched.description.trim().slice(0, 450);
          }
        } catch (error) { rendererLogger.debug('Inject URL & title even when page body cannot be fetched.', error); }
      }

      const cleanTitle = pageTitle || (() => {
        try {
          return new URL(pageUrl).hostname.replace(/^www\./, '');
        } catch {
          return pageUrl;
        }
      })();
      const formattedMarkdown = [
        `# ${cleanTitle}`,
        `Source: ${pageUrl}`,
        '',
        excerpt || '(No readable text excerpt extracted from page.)',
      ].join('\n');

      const built = await buildSmartPasteAttachment({
        text: formattedMarkdown,
        workspacePath: activeWorkspaceStore.get()?.path,
        preferredTitle: cleanTitle,
        sourceUrl: pageUrl,
      });

      injectComposerAttachment({
        attachment: built.attachment,
        rawText: built.rawText,
        lineCount: built.lineCount,
      });
    } finally {
      setIsAskingPage(false);
    }
  };

  const handleReload = () => {
    if (desktopBridge.isElectron && webviewRef.current?.reload) {
      webviewRef.current.reload();
    } else {
      setReloadNonce((prev) => prev + 1);
    }
    appendConsoleLog({
      level: 'info',
      message: `Reloaded ${activeUrl}`,
      source: activeUrl,
    });
  };

  const handleOpenExternal = async () => {
    const raw = (url || activeUrl).trim();
    if (!raw) {
      setExternalError('surface.error.resultUrlRequired');
      return;
    }
    const valid = validatedExternalUrl(raw);
    if (!valid) {
      setExternalError('surface.error.resultUrlInvalid');
      return;
    }
    setExternalError(null);
    setIsOpeningExternal(true);
    try {
      const result = await desktopBridge.sendIpc<OpenExternalResult>(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL, {
        url: valid,
      });
      if (!result?.ok) {
        setExternalError('surface.error.resultOpenFailed');
      }
    } catch {
      setExternalError('surface.error.resultOpenFailed');
    } finally {
      setIsOpeningExternal(false);
    }
  };

  if (!isActive) return null;

  return (
    <div className="flex-1 flex flex-col h-full bg-zv-canvas overflow-hidden relative">
      <div className="h-9 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center gap-1.5 shrink-0">
        {activeUrl ? (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              data-testid="browser-back-btn"
              onClick={handleGoBack}
              disabled={!canGoBack}
              className="size-6 flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-hover rounded-md transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:text-zv-muted"
              title={t('preview.back')}
              aria-label={t('preview.back')}
            >
              <IconChevronLeft size={14} />
            </button>
            <button
              type="button"
              data-testid="browser-forward-btn"
              onClick={handleGoForward}
              disabled={!canGoForward}
              className="size-6 flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-hover rounded-md transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:text-zv-muted"
              title={t('preview.forward')}
              aria-label={t('preview.forward')}
            >
              <IconChevronRight size={14} />
            </button>
            <button
              type="button"
              onClick={handleReload}
              className="size-6 flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-hover rounded-md transition-colors cursor-pointer shrink-0"
              title={t('action.reload')}
              aria-label={t('action.reload')}
            >
              <IconRefresh size={13} />
            </button>
          </div>
        ) : null}

        <form onSubmit={handleNavigate} className="flex-1 min-w-0 h-7 bg-zv-sunken/70 border border-zv-line rounded-lg px-2.5 flex items-center gap-2 text-zv-primary">
          {activeFaviconUrl ? (
            <img
              src={activeFaviconUrl}
              alt=""
              className="size-3.5 rounded-xs shrink-0 object-contain"
            />
          ) : (
            <IconWorld size={12} className="text-zv-muted shrink-0" />
          )}
          <input
            type="text"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              if (externalError) setExternalError(null);
            }}
            placeholder="https://..."
            data-testid="browser-url-input"
            className="w-full min-w-0 bg-transparent border-0 outline-none font-mono text-[11.5px] text-zv-secondary placeholder-zv-muted"
          />
        </form>

        {/* Primary 4 clean browser actions: Downloads, Inspect to Comment, Add Screenshot to Chat, Open External */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            data-testid="browser-downloads-btn"
            onClick={() => setIsDownloadsOpen((prev) => !prev)}
            className={`zv-btn-press relative size-6 flex items-center justify-center rounded-md border cursor-pointer shrink-0 ${
              isDownloadsOpen
                ? 'bg-zv-raised text-zv-primary border-zv-line'
                : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
            }`}
            title={t('workspace.browser.downloadsTitle')}
            aria-label={t('workspace.browser.downloadsTitle')}
          >
            <IconDownload size={13.5} stroke={1.75} />
            {browserDownloads.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[13px] h-[13px] px-0.5 rounded-full bg-zv-accent text-[8.5px] font-mono text-white flex items-center justify-center">
                {browserDownloads.length}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="browser-annotate-toggle-btn"
            onClick={() => toggleAnnotationMode()}
            className={`zv-btn-press size-6 flex items-center justify-center rounded-md border cursor-pointer shrink-0 ${
              isAnnotationActive
                ? 'bg-zv-accent-soft text-zv-accent border-zv-line-accent'
                : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
            }`}
            title="Inspect element to comment"
            aria-label="Inspect element to comment"
          >
            <IconPointer size={13.5} stroke={1.75} />
          </button>

          <button
            type="button"
            data-testid="browser-screenshot-btn"
            disabled={isCapturingScreenshot}
            onClick={() => {
              void handleCaptureScreenshot();
            }}
            className={`zv-btn-press size-6 flex items-center justify-center rounded-md border cursor-pointer shrink-0 disabled:opacity-45 ${
              screenshotCapturedToast
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
            }`}
            title="Add screenshot to conversation"
            aria-label="Add screenshot to conversation"
          >
            {screenshotCapturedToast ? <IconCheck size={13.5} /> : <IconCamera size={13.5} stroke={1.75} />}
          </button>

          <button
            type="button"
            data-testid="browser-open-external"
            disabled={isOpeningExternal}
            onClick={() => {
              void handleOpenExternal();
            }}
            className="size-6 flex items-center justify-center rounded-md border border-transparent text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0 disabled:opacity-40"
            title={t('workspace.openInExternalBrowser')}
            aria-label={t('workspace.openInExternalBrowser')}
          >
            <IconExternalLink size={13.5} stroke={1.75} />
          </button>
        </div>

        {activeUrl ? (
          <button
            type="button"
            data-testid="browser-ask-page-btn"
            onClick={() => {
              void handleAskAboutPage();
            }}
            disabled={isAskingPage}
            className="zv-btn-press h-6 px-2 flex items-center gap-1 rounded-md border border-zv-line bg-zv-raised/70 text-[11px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-50"
            title={t('preview.askAboutPage')}
            aria-label={t('preview.askAboutPage')}
          >
            <IconMessagePlus size={12.5} className="shrink-0" />
            <span>{t('preview.askShort')}</span>
          </button>
        ) : null}

        {activeUrl && !isLocal && (
          <button
            type="button"
            data-testid="browser-reader-toggle-btn"
            onClick={() =>
              setBrowserMode((prev) =>
                prev === 'reader' || shouldRenderReader ? 'live' : 'reader',
              )
            }
            className={`zv-btn-press size-6 flex items-center justify-center rounded-md border cursor-pointer shrink-0 ${
              shouldRenderReader
                ? 'bg-zv-raised text-zv-primary border-zv-line'
                : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
            }`}
            title={shouldRenderReader ? t('preview.liveView') : t('preview.readerMode')}
            aria-label={shouldRenderReader ? t('preview.liveView') : t('preview.readerMode')}
          >
            <IconFileText size={13} />
          </button>
        )}

          <button
            type="button"
            data-testid="browser-watch-toggle-btn"
            onClick={() => setBrowserMode(browserMode === 'watch' ? 'auto' : 'watch')}
            className={`zv-btn-press size-6 flex items-center justify-center rounded-md border cursor-pointer shrink-0 ${
              browserMode === 'watch'
                ? 'bg-zv-accent-soft text-zv-accent border-zv-line-accent'
                : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
            }`}
            title={t('blocoC.browser.watchMode')}
            aria-label={t('blocoC.browser.watchMode')}
          >
            <IconDeviceDesktop size={13} />
          </button>

          {activeUrl && (
            <button
              type="button"
              data-testid="browser-viewport-toggle-btn"
              onClick={() => setViewportMode((prev) => (prev === 'desktop' ? 'mobile' : 'desktop'))}
              className={`zv-btn-press size-6 flex items-center justify-center rounded-md border cursor-pointer shrink-0 ${
                viewportMode === 'mobile'
                  ? 'bg-zv-raised text-zv-primary border-zv-line'
                  : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
              }`}
              title={viewportMode === 'mobile' ? 'Desktop' : 'Mobile (390px)'}
              aria-label={viewportMode === 'mobile' ? 'Desktop' : 'Mobile (390px)'}
            >
              <IconDeviceMobile size={13} />
            </button>
          )}

          {activeUrl && (
            <button
              type="button"
              data-testid="browser-pip-toggle-btn"
              onClick={() => setIsPipOpen((prev) => !prev)}
              className={`zv-btn-press size-6 flex items-center justify-center rounded-md border cursor-pointer shrink-0 ${
                isPipOpen
                  ? 'bg-zv-accent-soft text-zv-accent border-zv-line-accent'
                  : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
              }`}
              title={t('preview.pipToggle')}
              aria-label={t('preview.pipToggle')}
            >
              <IconPictureInPicture size={13} />
            </button>
          )}

          {activeUrl && (
            <button
              type="button"
              data-testid="browser-record-flow-btn"
              onClick={() => void handleToggleRecordFlow()}
              className={`zv-tactile size-6 flex items-center justify-center rounded-md border transition-colors cursor-pointer shrink-0 ${
                isRecordingFlow
                  ? 'zv-voice-ring bg-zv-danger-soft text-zv-danger border-zv-line-danger'
                  : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
              }`}
              title={isRecordingFlow ? t('preview.stopRecording') : t('preview.recordFlow')}
              aria-label={isRecordingFlow ? t('preview.stopRecording') : t('preview.recordFlow')}
            >
              {isRecordingFlow ? <IconPlayerStop size={13} /> : <IconPlayerRecord size={13} />}
            </button>
          )}

          <PluginSlot name="browser-toolbar" />

        {activeUrl && (isLocal || isConsoleOpen || issueCount > 0) && (
          <button
            type="button"
            data-testid="browser-console-toggle-btn"
            onClick={() => setIsConsoleOpen(!isConsoleOpen)}
            className={`zv-btn-press relative size-6 flex items-center justify-center rounded-md border cursor-pointer shrink-0 ${
              isConsoleOpen
                ? 'bg-zv-raised text-zv-primary border-zv-line'
                : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
            }`}
            title={t('preview.toggleConsole')}
            aria-label={t('preview.toggleConsole')}
          >
            <IconTerminal size={13} />
            {issueCount > 0 && (
              <span
                data-testid="browser-console-badge"
                className={`absolute -top-1 -right-1 px-1 rounded-full text-[9px] font-mono leading-tight ${
                  errorCount > 0
                    ? 'bg-zv-danger-soft text-zv-danger border border-zv-line-danger'
                    : 'bg-zv-warning-soft text-zv-warning border border-zv-line-warning'
                }`}
              >
                {issueCount}
              </span>
            )}
          </button>
        )}
      </div>

      {isDownloadsOpen && (
        <div
          data-testid="browser-downloads-popover"
          className="absolute right-3 top-11 z-40 w-[300px] overflow-hidden rounded-xl border border-zv-line bg-zv-raised/96 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-center justify-between border-b border-zv-line/70 px-3 py-2">
            <span className="text-[11.5px] font-semibold text-zv-primary">{t('workspace.browser.downloadsTitle')}</span>
            <button
              type="button"
              onClick={() => setIsDownloadsOpen(false)}
              className="inline-flex size-5 items-center justify-center rounded-md text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
              aria-label={t('action.close')}
            >
              <IconX size={12} />
            </button>
          </div>
          {browserDownloads.length === 0 ? (
            <div className="px-3 py-5 text-center text-[11px] text-zv-muted">
              No downloads yet in this session.
            </div>
          ) : (
            <div className="max-h-[240px] divide-y divide-zv-line/50 overflow-y-auto">
              {browserDownloads.map((item) => {
                const pct =
                  item.totalBytes > 0
                    ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100))
                    : item.state === 'completed'
                      ? 100
                      : 0;
                return (
                  <div key={item.id} className="flex flex-col gap-1 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11.5px] font-medium text-zv-primary">
                        {item.fileName}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.savePath && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                void desktopBridge.sendIpc(IPC_CHANNELS.BROWSER_DOWNLOAD_OPEN, {
                                  savePath: item.savePath,
                                });
                              }}
                              className="rounded px-1.5 py-0.5 text-[10px] text-zv-secondary hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                            >
                              {t('action.open')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void desktopBridge.sendIpc(IPC_CHANNELS.BROWSER_DOWNLOAD_REVEAL, {
                                  savePath: item.savePath,
                                });
                              }}
                              title="Show in folder"
                              aria-label="Show in folder"
                              className="inline-flex size-5 items-center justify-center rounded text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
                            >
                              <IconFolderOpen size={12} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono text-zv-muted">
                      <span>{item.state}</span>
                      <span>{pct}%</span>
                    </div>
                    {item.state === 'progressing' && (
                      <div className="h-1 w-full overflow-hidden rounded-full bg-zv-sunken">
                        <div className="h-full bg-zv-accent transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {externalError ? (
        <div
          data-testid="browser-external-error"
          className="px-3 py-1.5 bg-zv-danger-soft border-b border-zv-line-danger text-[11px] text-zv-danger"
        >
          {t(externalError)}
        </div>
      ) : null}

      <div
        ref={previewStageRef}
        className="flex-1 bg-zv-canvas relative overflow-hidden flex flex-col"
      >
        <PreviewAnnotationOverlay
          isActive={isAnnotationActive}
          onToggle={() => toggleAnnotationMode()}
          pageTitle={readerData?.title || 'Preview'}
          pageUrl={activeUrl}
          resolveElementAtPoint={resolvePreviewElementAtPoint}
          captureElementCrop={captureElementCrop}
        />
        {isDraggingShield && (
          <div
            data-testid="browser-pointer-drag-shield"
            className="absolute inset-0 z-50 bg-transparent select-none cursor-default pointer-events-auto"
          />
        )}

        {browserMode === 'watch' ? (
          <BrowserWatchSurface />
        ) : !activeUrl ? (
          <div
            data-testid="browser-preview-unavailable"
            className="flex-1 flex flex-col items-center justify-center p-8 text-center text-zv-muted"
          >
            <IconWorld size={32} className="text-zv-disabled mb-2" />
            <p className="text-[12px] font-medium text-zv-secondary">{t('statusbar.state.unavailable')}</p>
          </div>
        ) : shouldRenderReader ? (
          <BrowserReaderView
            url={activeUrl}
            readerData={readerData}
            isLoading={isLoadingReader}
            canRetryLive={desktopBridge.isElectron || !readerData?.frameBlocked}
            onNavigateUrl={navigateReaderLink}
            onSwitchToLive={() => {
              setWebviewLoadFailed(false);
              setBrowserMode('live');
            }}
          />
        ) : desktopBridge.isElectron ? (
          <div
            className={`h-full transition-all duration-200 ${viewportMode === 'mobile' ? 'w-[390px] max-w-full mx-auto border-x border-zv-line shadow-sm' : 'w-full'}`}
            onPointerDown={() => setActivePreviewActTarget('preview-main')}
          >
            {React.createElement('webview', {
              ref: webviewRef,
              src: activeUrl,
              style: { width: '100%', height: '100%', border: 'none' },
              allowpopups: 'true',
            })}
          </div>
        ) : !isLocal && isLoadingReader && browserMode === 'auto' ? (
          <BrowserReaderView
            url={activeUrl}
            readerData={null}
            isLoading={true}
            canRetryLive={false}
            onNavigateUrl={navigateReaderLink}
            onSwitchToLive={() => setBrowserMode('live')}
          />
        ) : (
          <div className={`h-full transition-all duration-200 ${viewportMode === 'mobile' ? 'w-[390px] max-w-full mx-auto border-x border-zv-line shadow-sm' : 'w-full'}`}>
            <iframe
              ref={iframeRef}
              key={reloadNonce}
              src={activeUrl}
              title="Dev Preview"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              className="w-full h-full border-none bg-zv-canvas"
            />
          </div>
        )}
      </div>

      {isPipOpen && activeUrl && (
        <div
          data-testid="browser-pip-window"
          className="fixed bottom-5 right-5 z-50 w-[380px] h-[250px] rounded-xl border border-zv-line bg-zv-surface shadow-zv-xl flex flex-col overflow-hidden resize"
        >
          <div className="h-7 px-2.5 bg-zv-raised border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted shrink-0">
            <span className="truncate font-mono text-zv-primary">{activeUrl}</span>
            <button
              type="button"
              onClick={() => setIsPipOpen(false)}
              className="p-0.5 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary cursor-pointer"
              aria-label={t('action.close')}
            >
              <IconX size={12} />
            </button>
          </div>
          <iframe
            src={activeUrl}
            title="Browser PiP"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            className="flex-1 w-full border-none bg-zv-canvas"
          />
        </div>
      )}

      {isConsoleOpen && (
        <div
          data-testid="browser-console-drawer"
          className="h-36 border-t border-zv-line bg-zv-code flex flex-col overflow-hidden text-[11px] font-mono shrink-0"
        >
          <div className="h-6 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center justify-between text-zv-muted shrink-0 gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold text-zv-primary font-sans text-[10.5px]">
                {t('preview.console')}
              </span>
              {errorCount > 0 && (
                <span className="text-[10px] text-zv-danger">
                  {errorCount} err
                </span>
              )}
              {warnCount > 0 && (
                <span className="text-[10px] text-zv-warning">
                  {warnCount} warn
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] text-zv-muted font-sans truncate max-w-[200px]">
                {isLocal
                  ? t('preview.attachedLocal')
                  : t('preview.localOnlyConsole')}
              </span>
              <button
                type="button"
                data-testid="browser-console-send-chat-btn"
                onClick={() => {
                  const summary = consoleLogs
                    .slice(-12)
                    .map((l) => `[${l.level.toUpperCase()}] ${l.message}${l.line ? ` (:${l.line})` : ''}`)
                    .join('\n');
                  injectComposerContext(`[Browser Console @ ${activeUrl}]\n\`\`\`\n${summary}\n\`\`\`\n`);
                }}
                disabled={consoleLogs.length === 0}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-sans text-zv-accent hover:bg-zv-hover transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
                title={t('preview.askAboutPage')}
              >
                <IconMessagePlus size={11} />
                <span>{t('action.add')}</span>
              </button>
              <button
                type="button"
                data-testid="browser-console-clear-btn"
                onClick={() => setConsoleLogs([])}
                disabled={consoleLogs.length === 0}
                className="p-0.5 rounded text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
                title={t('preview.clearConsole')}
                aria-label={t('preview.clearConsole')}
              >
                <IconTrash size={11} />
              </button>
            </div>
          </div>
          <div className="flex-1 p-1.5 overflow-y-auto space-y-0.5 text-zv-secondary scrollbar-thin select-text">
            {consoleLogs.length === 0 ? (
              <div className="text-zv-muted italic p-2">Ready. Listening on {activeUrl}...</div>
            ) : (
              consoleLogs.map((entry) => {
                const shortSource = formatConsoleSource(entry.source);
                const locationText = shortSource
                  ? `${shortSource}${entry.line ? `:${entry.line}` : ''}`
                  : entry.line
                  ? `:${entry.line}`
                  : '';

                return (
                  <div
                    key={entry.id}
                    className={`flex items-start justify-between gap-2 px-1.5 py-0.5 rounded ${
                      entry.level === 'error'
                        ? 'bg-zv-danger-soft text-zv-danger'
                        : entry.level === 'warn'
                        ? 'bg-zv-warning-soft text-zv-warning'
                        : 'hover:bg-zv-hover/50 text-zv-secondary'
                    }`}
                  >
                    <div className="flex items-start gap-1.5 min-w-0 flex-1">
                      <span
                        className={`uppercase text-[9px] font-semibold px-1 py-0.25 rounded shrink-0 mt-0.5 ${
                          entry.level === 'error'
                            ? 'bg-zv-danger-solid/20 text-zv-danger'
                            : entry.level === 'warn'
                            ? 'bg-zv-warning-solid/20 text-zv-warning'
                            : 'bg-zv-sunken text-zv-muted'
                        }`}
                      >
                        {entry.level}
                      </span>
                      <span className="break-words whitespace-pre-wrap min-w-0 flex-1">
                        {entry.message}
                      </span>
                    </div>
                    {locationText && (
                      <span
                        className="text-[10px] text-zv-muted shrink-0 truncate max-w-[120px]"
                        title={
                          entry.source
                            ? `${entry.source}${entry.line ? `:${entry.line}` : ''}`
                            : locationText
                        }
                      >
                        {locationText}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const DevPreviewPane: React.FC<DevPreviewPaneProps> = ({
  activeTab = 'terminal',
  onTabChange,
  onClose,
  onToggleSplit,
  onToggleExpand,
  isMaximized = false,
  isDraggingParent = false,
  isStacked = false,
  isSecondaryPane = false,
}) => {
  const t = useTranslator();
  const activeSessionId = useStore(activeSessionIdStore);
  const activeRailWidgetId = useStore($activeRailWidgetId);
  const desktopWidgets = useStore($desktopWidgets);
  const activeRailWidget = activeRailWidgetId ? desktopWidgets[activeRailWidgetId] : undefined;
  const watches = useStore($watchesList);
  const [isTabMenuOpen, setIsTabMenuOpen] = useState(false);
  const tabMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isTabMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (tabMenuRef.current && !tabMenuRef.current.contains(e.target as Node)) {
        setIsTabMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [isTabMenuOpen]);

  const normalizedTab = normalizeTab(activeTab);
  const [hasOpenedTerminal, setHasOpenedTerminal] = useState(normalizedTab === 'terminal');
  useEffect(() => {
    if (normalizedTab === 'terminal') {
      setHasOpenedTerminal(true);
    }
  }, [normalizedTab]);
  const showWatchesTab = watches.length > 0 || normalizedTab === 'watches';

  const getTabLabelAndIcon = () => {
    switch (normalizedTab) {
      case 'terminal':
        return { label: t('common.terminal'), icon: <IconTerminal size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'files':
        return { label: t('common.files'), icon: <IconFolder size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'browser':
        return { label: t('workspace.rightRail.browser'), icon: <IconWorld size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'screen':
        return { label: t('screen.tabLabel'), icon: <IconDeviceDesktop size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'sources':
        return { label: t('chat.sources.label'), icon: <IconBook size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'changes':
        return { label: t('workspace.rightRail.changes'), icon: <IconGitBranch size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'session':
        return { label: t('common.session'), icon: <IconLayoutSidebar size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'studio':
        return { label: t('common.studio'), icon: <IconCode size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'watches':
        return {
          label: t('watches.tabLabel'),
          icon: <IconActivity size={14} stroke={1.4} className="text-zv-secondary" />,
        };
      case 'widget':
        return { label: t('workspace.rightRail.surface'), icon: <IconPuzzle size={14} stroke={1.4} className="text-zv-secondary" /> };
    }
  };

  const { label, icon } = getTabLabelAndIcon();

  const availableTabs: readonly { readonly id: RightRailTab; readonly label: string; readonly icon: React.ReactNode }[] = [
    { id: 'terminal', label: t('common.terminal'), icon: <IconTerminal size={13} stroke={1.4} /> },
    { id: 'files', label: t('common.files'), icon: <IconFolder size={13} stroke={1.4} /> },
    { id: 'browser', label: t('workspace.rightRail.browser'), icon: <IconWorld size={13} stroke={1.4} /> },
    { id: 'screen', label: t('screen.tabLabel'), icon: <IconDeviceDesktop size={13} stroke={1.4} /> },
    { id: 'sources', label: t('chat.sources.label'), icon: <IconBook size={13} stroke={1.4} /> },
    { id: 'changes', label: t('workspace.rightRail.changes'), icon: <IconGitBranch size={13} stroke={1.4} /> },
    { id: 'session', label: t('common.session'), icon: <IconLayoutSidebar size={13} stroke={1.4} /> },
    { id: 'studio', label: t('common.studio'), icon: <IconCode size={13} stroke={1.4} /> },
    ...(showWatchesTab
      ? [
          {
            id: 'watches' as const,
            label: t('watches.tabLabel'),
            icon: <IconActivity size={13} stroke={1.4} />,
          },
        ]
      : []),
    { id: 'widget', label: t('workspace.rightRail.surface'), icon: <IconPuzzle size={13} stroke={1.4} /> },
  ];

  const renderContent = () => {
    switch (normalizedTab) {
      case 'files':
        return (
          <FilesPane
            onOpenFileInStudio={(filePath) => {
              openFileInStudio(filePath);
              onTabChange?.('studio');
            }}
            onSwitchTab={(tab) => onTabChange?.(tab)}
          />
        );
      case 'changes':
        return <ChangesPane />;
      case 'browser':
        return <RealBrowserView isActive={true} isDraggingShield={isDraggingParent} />;
      case 'screen':
        return <BotScreenPane sessionId={activeSessionId || 'default_tenant'} />;
      case 'sources':
        return <SourcesRightPane />;
      case 'terminal':
        return null;
      case 'studio':
        return <ZavorthStudioPane />;
      case 'session':
        return (
          <SessionDetailsCard
            onOpenStudio={() => onTabChange?.('studio')}
            onReviewChanges={() => onTabChange?.('changes')}
          />
        );
      case 'watches':
        return <WatchesPane />;
      case 'widget':
        return (
          <div className="flex-1 h-full overflow-y-auto p-3 bg-zv-canvas space-y-4">
            {activeRailWidget ? (
              activeRailWidget.widgetCode ? (
                <PrismWidgetSurface widget={activeRailWidget} fullView />
              ) : (
                <div className="rounded-2xl border border-zv-line/70 bg-transparent">
                  <PrismWidgetSurface widget={activeRailWidget} />
                </div>
              )
            ) : (
              <>
                <PinnedWidgetsDashboard onSendIntent={(prompt) => injectComposerContext(prompt)} />
                <PrismPlaygroundGallery onSendIntent={(prompt) => injectComposerContext(prompt)} />
              </>
            )}
          </div>
        );
    }
  };

  return (
    <div className="h-full flex flex-col bg-zv-canvas select-none text-[12px] overflow-hidden relative">
      {/* Minimalist Unified Top Header */}
      <div className="h-9 px-3 bg-zv-canvas border-b border-zv-line flex items-center justify-between shrink-0">
        <div className="relative flex items-center" ref={tabMenuRef}>
          <button
            type="button"
            data-testid={isSecondaryPane ? 'dev-preview-secondary-tab-btn' : 'dev-preview-tab-btn'}
            onClick={() => onTabChange && setIsTabMenuOpen((prev) => !prev)}
            className="flex items-center gap-1.5 px-1 py-0.5 rounded hover:bg-zv-hover font-medium text-zv-primary text-[12.5px] cursor-pointer transition-colors"
            title={t('workspace.switchPanelTab')}
          >
            {icon}
            <span className="capitalize">{label}</span>
            {onTabChange && <IconChevronDown size={11} className="text-zv-muted ml-0.5" />}
          </button>

          {isTabMenuOpen && onTabChange && (
            <div
              data-testid="dev-preview-tab-menu"
              className="absolute left-0 top-8 z-50 w-44 rounded-xl border border-zv-line bg-zv-overlay/95 backdrop-blur-md p-1 shadow-xl text-[11.5px] flex flex-col gap-0.5 animate-in fade-in zoom-in-95 duration-100"
            >
              {availableTabs.map((tabItem) => (
                <button
                  key={tabItem.id}
                  type="button"
                  data-testid={`dev-preview-tab-${tabItem.id}`}
                  onClick={() => {
                    onTabChange(tabItem.id);
                    setIsTabMenuOpen(false);
                  }}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                    normalizedTab === tabItem.id
                      ? 'bg-zv-raised text-zv-primary font-medium'
                      : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
                  }`}
                >
                  <span className="shrink-0">{tabItem.icon}</span>
                  <span className="capitalize">{tabItem.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5 text-zv-muted">
          {onToggleSplit && (
            <button
              type="button"
              data-testid="right-panel-toggle-split-btn"
              onClick={onToggleSplit}
              className={`w-6 h-6 flex items-center justify-center rounded-md hover:text-zv-primary hover:bg-zv-hover cursor-pointer transition-colors ${
                isStacked ? 'bg-zv-raised text-zv-primary' : ''
              }`}
              title={isStacked ? t('workspace.closeSplitPane') : t('workspace.splitPane')}
              aria-label={isStacked ? t('workspace.closeSplitPane') : t('workspace.splitPane')}
            >
              <IconLayoutRows size={13} stroke={1.5} />
            </button>
          )}

          {onToggleExpand && !isSecondaryPane && (
            <button
              type="button"
              onClick={onToggleExpand}
              className={`w-6 h-6 flex items-center justify-center rounded-md hover:text-zv-primary hover:bg-zv-hover cursor-pointer transition-colors ${
                isMaximized ? 'bg-zv-raised text-zv-primary' : ''
              }`}
              title={isMaximized ? t('action.minimize') : t('action.maximize')}
              aria-label={isMaximized ? t('action.minimize') : t('action.maximize')}
            >
              <IconArrowsMaximize size={13} stroke={1.5} />
            </button>
          )}

          {onClose && (
            <button
              type="button"
              data-testid={isSecondaryPane ? 'right-panel-secondary-close-btn' : 'right-panel-close-btn'}
              onClick={onClose}
              className="w-6 h-6 flex items-center justify-center rounded-md hover:text-zv-primary hover:bg-zv-hover cursor-pointer transition-colors"
              title={`${t('workspace.closePanel')} (Ctrl+Shift+B)`}
              aria-label={t('workspace.closePanel')}
            >
              <IconX size={14} stroke={1.5} />
            </button>
          )}
        </div>
      </div>

      {/* Pane Content — TerminalPane mounts on first visit and stays mounted so active PTY survives tab switches */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
        {hasOpenedTerminal && (
          <div className={activeTab === 'terminal' ? 'flex-1 flex flex-col min-h-0' : 'hidden'}>
            <TerminalPane isVisible={activeTab === 'terminal'} />
          </div>
        )}
        {activeTab !== 'terminal' && renderContent()}
      </div>
    </div>
  );
};
