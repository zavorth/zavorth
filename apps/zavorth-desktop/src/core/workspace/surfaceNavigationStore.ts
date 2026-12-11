import { useEffect, useState } from 'react';
import { atom } from 'nanostores';
import type { ChatAttachment, MediaLightboxItem, ParsedCitation } from '@zavorth/ui/features/chat';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { parseDeepLink } from '../../../electron/deep-link.js';
import { routeDeepLink } from '@/core/shell/DeepLinkBridge';
import { openRightPaneTab } from '@/core/workspace/workspaceLayoutStorage';
import { openFileInStudio } from '@/core/studio/StudioStore';
import { rendererLogger } from '../logging/rendererLogger.js';

/**
 * Target URL currently requested by chat links, Prism widgets, or Lightbox source buttons
 * for rendering inside the right-rail embedded browser.
 */
export const $browserTargetUrl = atom<string | null>(null);
export const $browserNavigationNonce = atom<number>(0);
export const $pendingOpenFilePath = atom<string | null>(null);
export const $lightboxRequest = atom<MediaLightboxItem | null>(null);
export const $sourcesPanelList = atom<readonly ParsedCitation[]>([]);
export const $composerContextInjection = atom<{ readonly text: string; readonly nonce: number } | null>(null);
export const $composerAttachmentInjection = atom<{
  readonly attachment: ChatAttachment;
  readonly rawText: string;
  readonly lineCount: number;
  readonly nonce: number;
} | null>(null);

export function openSourcesInRightRail(sources: readonly ParsedCitation[]): void {
  $sourcesPanelList.set(sources);
  openRightPaneTab('sources');
}

export interface ComposerQuotedSelection {
  readonly text: string;
  readonly sourceTitle?: string;
}

export interface QuoteHighlightRect {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

export interface ComposerQuoteItem {
  readonly id: string;
  readonly text: string;
  readonly comment: string;
  readonly sourceTitle?: string;
  readonly pinTop?: number;
  readonly pinLeft?: number;
  readonly highlightRects?: readonly QuoteHighlightRect[];
  readonly createdAt: number;
}

export const $composerQuotes = atom<readonly ComposerQuoteItem[]>([]);
export const $activeEditingQuoteId = atom<string | null>(null);
export const $focusedQuoteId = atom<string | null>(null);

let focusQuoteTimer: ReturnType<typeof setTimeout> | null = null;

export function focusComposerQuote(id: string): void {
  const quote = $composerQuotes.get().find((q) => q.id === id);
  if (!quote) return;
  $focusedQuoteId.set(id);
  const container = document.getElementById('chat-messages-container');
  if (container && typeof quote.pinTop === 'number') {
    container.scrollTo({
      top: Math.max(0, quote.pinTop - 140),
      behavior: 'smooth',
    });
  }
  if (focusQuoteTimer) clearTimeout(focusQuoteTimer);
  focusQuoteTimer = setTimeout(() => {
    if ($focusedQuoteId.get() === id) {
      $focusedQuoteId.set(null);
    }
  }, 1400);
}

export function updateComposerQuoteGeometry(
  id: string,
  geometry: {
    readonly pinTop: number;
    readonly pinLeft: number;
    readonly highlightRects: readonly QuoteHighlightRect[];
  },
): void {
  $composerQuotes.set(
    $composerQuotes.get().map((q) =>
      q.id === id
        ? {
            ...q,
            pinTop: geometry.pinTop,
            pinLeft: geometry.pinLeft,
            highlightRects: geometry.highlightRects,
          }
        : q,
    ),
  );
}

export function addComposerQuote(params: {
  readonly text: string;
  readonly comment?: string;
  readonly sourceTitle?: string;
  readonly pinTop?: number;
  readonly pinLeft?: number;
  readonly highlightRects?: readonly QuoteHighlightRect[];
}): ComposerQuoteItem | null {
  const cleanText = params.text.trim();
  if (!cleanText) return null;
  const item: ComposerQuoteItem = {
    id: `quote-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: cleanText,
    comment: (params.comment ?? '').trim(),
    sourceTitle: params.sourceTitle,
    pinTop: params.pinTop,
    pinLeft: params.pinLeft,
    highlightRects: params.highlightRects,
    createdAt: Date.now(),
  };
  $composerQuotes.set([...$composerQuotes.get(), item]);
  return item;
}

export function setActiveEditingQuoteId(id: string | null): void {
  $activeEditingQuoteId.set(id);
}

export function updateComposerQuoteComment(id: string, comment: string): void {
  const clean = comment.trim();
  $composerQuotes.set(
    $composerQuotes.get().map((q) => (q.id === id ? { ...q, comment: clean } : q)),
  );
}

export function removeComposerQuote(id: string): void {
  if ($activeEditingQuoteId.get() === id) {
    $activeEditingQuoteId.set(null);
  }
  $composerQuotes.set($composerQuotes.get().filter((q) => q.id !== id));
}

export function clearComposerQuotes(): void {
  $activeEditingQuoteId.set(null);
  $composerQuotes.set([]);
}

export function formatComposerQuotesForPrompt(quotes: readonly ComposerQuoteItem[]): string {
  if (quotes.length === 0) return '';
  return quotes
    .map((q, idx) => {
      const header = q.sourceTitle
        ? `[Quoted excerpt #${idx + 1} from "${q.sourceTitle}"]`
        : quotes.length > 1
          ? `[Quoted excerpt #${idx + 1}]`
          : '[Quoted excerpt]';
      const blockquote = q.text
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
      return q.comment ? `${header}\n${blockquote}\nComment: ${q.comment}` : `${header}\n${blockquote}`;
    })
    .join('\n\n');
}

export const $composerQuotedSelection = atom<ComposerQuotedSelection | null>(null);

export function setComposerQuote(quote: ComposerQuotedSelection | null): void {
  if (!quote || !quote.text.trim()) {
    $composerQuotedSelection.set(null);
    return;
  }
  addComposerQuote({ text: quote.text, sourceTitle: quote.sourceTitle });
  $composerQuotedSelection.set(null);
}

export function clearComposerQuote(): void {
  $composerQuotedSelection.set(null);
  clearComposerQuotes();
}

export function injectComposerContext(text: string): void {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return;
  const prevNonce = $composerContextInjection.get()?.nonce ?? 0;
  $composerContextInjection.set({ text: trimmed, nonce: prevNonce + 1 });
}

export function injectComposerAttachment(payload: {
  readonly attachment: ChatAttachment;
  readonly rawText: string;
  readonly lineCount: number;
}): void {
  const prevNonce = $composerAttachmentInjection.get()?.nonce ?? 0;
  $composerAttachmentInjection.set({
    ...payload,
    nonce: prevNonce + 1,
  });
}

export function openMediaLightbox(item: MediaLightboxItem | null): void {
  $lightboxRequest.set(item);
}

export function parseSafeHttpUrl(rawUrl: string | undefined | null): URL | null {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getSiteOrigin(rawUrl: string | undefined | null): string | null {
  const parsed = parseSafeHttpUrl(rawUrl);
  return parsed ? parsed.origin : null;
}

export function openUrlInEmbeddedBrowser(rawUrl: string): boolean {
  const deepLink = parseDeepLink(rawUrl);
  if (deepLink) {
    routeDeepLink(deepLink);
    return true;
  }
  const parsed = parseSafeHttpUrl(rawUrl);
  if (!parsed) return false;
  $browserTargetUrl.set(parsed.toString());
  $browserNavigationNonce.set($browserNavigationNonce.get() + 1);
  openRightPaneTab('browser');
  return true;
}

export async function openUrlExternally(rawUrl: string): Promise<boolean> {
  const parsed = parseSafeHttpUrl(rawUrl);
  if (!parsed) return false;
  try {
    const result = await desktopBridge.openExternalUrl(parsed.toString());
    return result.ok;
  } catch (error: unknown) {
    rendererLogger.warn('[SurfaceNavigation] External URL open failed:', error);
    return false;
  }
}

export function openFileInSidePanel(filePath: string): boolean {
  const trimmed = String(filePath ?? '').trim();
  if (!trimmed) return false;

  const cleanPath = trimmed.replace(/#L\d+(?:-L?\d+)?$/i, '').trim();
  $pendingOpenFilePath.set(cleanPath);
  openFileInStudio(cleanPath);
  openRightPaneTab('studio');

  void desktopBridge
    .readWorkspaceFile({ filePath: cleanPath })
    .then((result) => {
      if (typeof result.content === 'string') {
        openFileInStudio(cleanPath, result.content, undefined, undefined, undefined, result.content);
      }
    })
    .catch((error: unknown) => {
      rendererLogger.warn('[SurfaceNavigation] Workspace file read error:', { filePath: cleanPath, error });
    });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('zavorth:open-file', { detail: { filePath: cleanPath } }));
  }
  return true;
}

export function consumePendingOpenFilePath(): string | null {
  const current = $pendingOpenFilePath.get();
  if (!current) return null;
  $pendingOpenFilePath.set(null);
  return current;
}

export async function openFileExternally(filePath: string): Promise<boolean> {
  const trimmed = String(filePath ?? '').trim();
  if (!trimmed) return false;
  try {
    const result = await desktopBridge.openFileExternal(trimmed);
    if (!result.ok) {
      openFileInSidePanel(trimmed);
    }
    return result.ok;
  } catch (error: unknown) {
    rendererLogger.warn('[SurfaceNavigation] External file open failed:', error);
    openFileInSidePanel(trimmed);
    return false;
  }
}

const resolvedFaviconMemoryCache = new Map<string, string | null>();
const inflightFaviconRequests = new Map<string, Promise<string | null>>();

export async function resolveFaviconDataUrl(rawUrl: string): Promise<string | null> {
  const origin = getSiteOrigin(rawUrl);
  if (!origin) return null;
  if (resolvedFaviconMemoryCache.has(origin)) {
    return resolvedFaviconMemoryCache.get(origin) ?? null;
  }
  const existingRequest = inflightFaviconRequests.get(origin);
  if (existingRequest) {
    return existingRequest;
  }

  const request = (async (): Promise<string | null> => {
    try {
      const response = await desktopBridge.resolveFavicon(origin);
      if (response.ok && response.dataUrl) {
        resolvedFaviconMemoryCache.set(origin, response.dataUrl);
        return response.dataUrl;
      }
    } catch (error) { rendererLogger.debug('Desktop IPC unavailable in Web mode; fall through to standard origin favicon.', error); } finally {
      inflightFaviconRequests.delete(origin);
    }

    const webFallbackUrl = `${origin}/favicon.ico`;
    resolvedFaviconMemoryCache.set(origin, webFallbackUrl);
    return webFallbackUrl;
  })();

  inflightFaviconRequests.set(origin, request);
  return request;
}

/**
 * Resolves a cached per-origin favicon asynchronously, returning `null` while loading or offline.
 */
export function useFaviconUrl(rawUrl: string | undefined | null): string | null {
  const origin = getSiteOrigin(rawUrl);
  const [faviconUrl, setFaviconUrl] = useState<string | null>(() =>
    origin ? resolvedFaviconMemoryCache.get(origin) ?? null : null,
  );

  useEffect(() => {
    if (!origin) {
      setFaviconUrl(null);
      return;
    }
    if (resolvedFaviconMemoryCache.has(origin)) {
      setFaviconUrl(resolvedFaviconMemoryCache.get(origin) ?? null);
      return;
    }
    let cancelled = false;
    void resolveFaviconDataUrl(origin).then((resolved) => {
      if (!cancelled) {
        setFaviconUrl(resolved);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [origin]);

  return faviconUrl;
}
