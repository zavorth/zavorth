import React, { memo, useState, useId, useCallback, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Icon, describeFileType, type FileTypeTone } from '../../icons';
import { useTranslator } from '../../i18n';
import type { ChatAttachment } from './types';
import { MediaLightbox, type MediaLightboxItem } from './MediaLightbox';
import {
  matchLeadingCitationGroup,
  normalizeCitationPunctuation,
  stripRedundantSourcesFooter,
  type ParsedCitation,
} from './citationDirectives';
import { InlineCitationPillGroup, SourcesClusterDrawer } from './SourcesClusterDrawer';
import { SecretText } from './SecretText';
import { MathExpression } from './MathExpression';
import {
  EMBED_CONSENT_STORAGE_KEY,
  RichDiagramEmbed,
  RichUrlEmbedCard,
  clearAllEmbedConsents,
  extractMapCoordinates,
  extractYouTubeVideoId,
  getEmbedConsentHosts,
  injectThemePrelude,
  parseMermaidGraph,
  resolveRichEmbedTarget,
  sanitizeSvgMarkup,
  setEmbedHostConsent,
  type ResolvedRichEmbed,
  type RichEmbedProviderKind,
} from './ChatRichEmbeds';
import {
  AskDirectiveCard,
  AudioWaveformEmbed,
  ChatFirstActionCard,
  DiffHunkEmbed,
  FollowUpChipsEmbed,
  InteractiveTableEmbed,
  JsonHttpInspectorEmbed,
  MapEmbed,
  SheetEmbed,
  TimelineEmbed,
  parseAskDirectivePayload,
  parseAudioEmbedPayload,
  parseChatFirstActionPayload,
  parseFollowUpSuggestionsPayload,
  parseHttpInspectorPayload,
  parseMapEmbedPayload,
  parseSheetEmbedPayload,
  parseTableEmbedPayload,
  parseTimelineEmbedPayload,
  parseUnifiedDiff,
  type AskDirectiveSpec,
  type ChatFirstActionSpec,
  type EmbedOutcome,
} from './embeds';

export {
  EMBED_CONSENT_STORAGE_KEY,
  RichDiagramEmbed,
  RichUrlEmbedCard,
  clearAllEmbedConsents,
  extractMapCoordinates,
  extractYouTubeVideoId,
  getEmbedConsentHosts,
  injectThemePrelude,
  parseMermaidGraph,
  resolveRichEmbedTarget,
  sanitizeSvgMarkup,
  setEmbedHostConsent,
  type ResolvedRichEmbed,
  type RichEmbedProviderKind,
};
import {
  collectMarkdownLinkDefinitions,
  containsUnescapedPipe,
  isMarkdownLinkDefinitionLine,
  matchLeadingMarkdownReferenceLink,
  matchLeadingMarkdownShortcutReference,
  normalizeMarkdownReferenceLabel,
  parseMarkdownDestination,
  parseMarkdownTable,
  type MarkdownDestination,
} from './markdown';

export interface RichWidgetSpecPayload {
  readonly id?: string | undefined;
  readonly title: string;
  readonly template?: string | undefined;
  readonly widgetCode?: string | undefined;
  readonly report?: Record<string, unknown> | undefined;
  readonly size?: 'inline' | 'compact' | 'expanded' | 'full' | string | undefined;
  readonly state?: Record<string, unknown> | undefined;
}

export interface RichCodeBlockSlotProps {
  readonly language: string;
  readonly code: string;
  readonly isWrapped: boolean;
}

export interface RichLinkPreviewMetadata {
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly imageUrl?: string | undefined;
  readonly faviconUrl?: string | undefined;
  readonly host?: string | undefined;
  readonly finalUrl?: string | undefined;
}

export interface RichMessageBodyProps {
  readonly content: string;
  readonly attachments?: readonly ChatAttachment[] | undefined;
  readonly widgetIds?: readonly string[] | undefined;
  readonly isStreaming?: boolean | undefined;
  readonly className?: string | undefined;
  readonly onOpenLightbox?: ((item: MediaLightboxItem) => void) | undefined;
  readonly onOpenInFiles?: ((filePath: string) => void) | undefined;
  readonly onOpenFileExternal?: ((filePath: string) => void) | undefined;
  readonly onOpenUrl?: ((url: string) => void) | undefined;
  readonly onOpenSources?: ((sources: readonly ParsedCitation[]) => void) | undefined;
  readonly onOpenExternalUrl?: ((url: string) => void) | undefined;
  readonly resolveFaviconUrl?: ((url: string) => Promise<string | null>) | undefined;
  readonly resolveLinkPreview?: ((url: string) => Promise<RichLinkPreviewMetadata | null>) | undefined;
  readonly renderCodeContent?: ((props: RichCodeBlockSlotProps) => React.ReactNode) | undefined;
  readonly renderWidget?: ((
    specOrId: RichWidgetSpecPayload | string,
    key: string,
  ) => React.ReactNode) | undefined;
  readonly onChatFirstAction?: ((spec: ChatFirstActionSpec) => void | Promise<void>) | undefined;
  readonly onSelectAskOption?: ((answer: string, spec: AskDirectiveSpec) => void | Promise<void>) | undefined;
  readonly onSelectFollowUp?: ((prompt: string) => void | Promise<void>) | undefined;
  /** Structured outcome reported by interactive embeds (sheet sends, map picks). */
  readonly onEmbedOutcome?: ((outcome: EmbedOutcome) => void) | undefined;
  readonly onVisualizeTable?: ((prompt: string) => void | Promise<void>) | undefined;
  readonly onOpenCodeInStudio?: ((payload: { readonly language: string; readonly code: string }) => void) | undefined;
  readonly onOpenCodeInBrowser?: ((payload: { readonly language: string; readonly code: string }) => void) | undefined;
}

export function isSafeLinkUrl(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  if (
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('vbscript:')
  ) {
    return false;
  }
  return true;
}

export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('vbscript:') ||
    trimmed.startsWith('data:text/html')
  ) {
    return false;
  }
  // A raw filesystem path is not a URL. The renderer must never hand it to an
  // <img>/<video>/<audio> element: outside the Electron protocol it resolves
  // relative to the page and renders a broken asset.
  if (/^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith('\\\\')) {
    return false;
  }
  if (trimmed.startsWith('data:')) {
    return (
      trimmed.startsWith('data:image/') ||
      trimmed.startsWith('data:audio/') ||
      trimmed.startsWith('data:video/') ||
      trimmed.startsWith('data:application/pdf') ||
      trimmed.startsWith('data:application/json') ||
      trimmed.startsWith('data:text/plain') ||
      trimmed.startsWith('data:application/octet-stream')
    );
  }
  return true;
}

export function formatAttachmentSize(sizeBytes?: number): string {
  if (typeof sizeBytes !== 'number' || !Number.isFinite(sizeBytes) || sizeBytes < 0) {
    return '';
  }
  if (sizeBytes < 1024) {
    return `${Math.round(sizeBytes)} B`;
  }
  const kb = sizeBytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function resolveAttachmentSource(attachment: ChatAttachment): string {
  if (attachment.dataUrl && isSafeMediaUrl(attachment.dataUrl)) {
    return attachment.dataUrl;
  }
  if (attachment.url && isSafeMediaUrl(attachment.url)) {
    return attachment.url;
  }
  if (attachment.filePath) {
    const filePath = attachment.filePath.trim();
    // Only a real file URL is renderable. A bare path (for example
    // `C:\Users\...\image.png`) is metadata for the "open in files" action,
    // not a media source.
    if (/^file:\/\//i.test(filePath) && isSafeMediaUrl(filePath)) {
      return filePath;
    }
  }
  return '';
}

function inferMediaKindFromUrl(url: string): 'image' | 'video' | 'audio' {
  const lower = url.trim().toLowerCase();
  if (lower.startsWith('data:video/') || /\.(mp4|webm|mov|ogv)(\?|#|$)/.test(lower)) {
    return 'video';
  }
  if (lower.startsWith('data:audio/') || /\.(mp3|wav|ogg|m4a|aac|flac)(\?|#|$)/.test(lower)) {
    return 'audio';
  }
  return 'image';
}

function isPrismFenceLanguage(language: string): boolean {
  const cleanLang = language.trim().toLowerCase();
  return (
    cleanLang === 'prism' ||
    cleanLang === 'widget' ||
    cleanLang === 'prism-ui' ||
    cleanLang === 'prismui' ||
    cleanLang === 'openui' ||
    cleanLang === 'agui' ||
    cleanLang === 'ag-ui' ||
    cleanLang === 'a2ui' ||
    cleanLang === 'ui-tree'
  );
}

function extractCompleteDslLines(rawCode: string): string {
  const lines = rawCode.split(/\r?\n/);
  const complete: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i]!.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) continue;
    const openIdx = trimmed.indexOf('(');
    const closeIdx = trimmed.lastIndexOf(')');
    if (i === lines.length - 1 && (openIdx <= 0 || closeIdx <= openIdx)) {
      continue;
    }
    if (openIdx > 0 && closeIdx > openIdx) {
      complete.push(trimmed);
    }
  }
  return complete.join('\n');
}

export function tryParsePrismFence(language: string, code: string): RichWidgetSpecPayload | null {
  if (!isPrismFenceLanguage(language)) {
    return null;
  }
  const cleanLang = language.trim().toLowerCase();
  const trimmedCode = code.trim();
  if (!trimmedCode) return null;

  // 1. JSON array payloads (e.g., AG-UI event streams: [{ "type": "STATE_SNAPSHOT", ... }])
  if (trimmedCode.startsWith('[') && trimmedCode.endsWith(']')) {
    try {
      const parsed: unknown = JSON.parse(trimmedCode);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return {
          title: cleanLang === 'agui' || cleanLang === 'ag-ui' ? 'AG-UI Live Surface' : 'Prism Surface',
          template: 'ui-tree',
          report: parsed as unknown as Record<string, unknown>,
          size: 'inline',
        };
      }
    } catch {
      return null;
    }
  }

  // 2. JSON object payloads (native Prism wrapper, root ui-tree, A2UI, OpenUI JSON, or single AG-UI event)
  if (trimmedCode.startsWith('{') && trimmedCode.endsWith('}')) {
    try {
      const parsed: unknown = JSON.parse(trimmedCode);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return null;
      }
      const record = parsed as Record<string, unknown>;
      const hasTitle = typeof record.title === 'string' && record.title.trim().length > 0;
      const hasTemplate = typeof record.template === 'string' && record.template.trim().length > 0;
      const hasWidgetCode =
        typeof record.widgetCode === 'string' && record.widgetCode.trim().length > 0;
      const hasHtml = typeof record.html === 'string' && record.html.trim().length > 0;
      const hasReport =
        record.report !== undefined &&
        record.report !== null &&
        (typeof record.report === 'object' || typeof record.report === 'string');

      const isRootUniversalTree =
        Array.isArray(record.blocks) ||
        Array.isArray(record.components) ||
        Array.isArray(record.surface) ||
        typeof record.component === 'string' ||
        typeof record.type === 'string';

      if (!hasTitle && !hasTemplate && !hasWidgetCode && !hasHtml && !hasReport) {
        if (!isRootUniversalTree) {
          return null;
        }
        return {
          id: typeof record.id === 'string' && record.id.trim() ? record.id.trim() : undefined,
          title:
            typeof record.name === 'string' && record.name.trim()
              ? record.name.trim()
              : cleanLang === 'a2ui'
                ? 'A2UI Surface'
                : cleanLang === 'openui'
                  ? 'OpenUI Surface'
                  : 'Prism Surface',
          template: 'ui-tree',
          report: record,
          size: typeof record.size === 'string' ? record.size : 'inline',
        };
      }

      const title = hasTitle
        ? (record.title as string).trim()
        : hasTemplate
          ? (record.template as string).trim()
          : typeof record.id === 'string'
            ? record.id.trim()
            : '';

      return {
        id: typeof record.id === 'string' && record.id.trim() ? record.id.trim() : undefined,
        title,
        template: hasTemplate
          ? (record.template as string).trim()
          : hasReport && !hasWidgetCode && !hasHtml
            ? 'ui-tree'
            : undefined,
        widgetCode: hasWidgetCode
          ? (record.widgetCode as string)
          : hasHtml
            ? (record.html as string)
            : undefined,
        report: hasReport ? (record.report as Record<string, unknown>) : undefined,
        size: typeof record.size === 'string' ? record.size : 'inline',
        state:
          record.state !== null &&
          typeof record.state === 'object' &&
          !Array.isArray(record.state)
            ? (record.state as Record<string, unknown>)
            : undefined,
      };
    } catch {
      return null;
    }
  }

  // 3. Line-oriented OpenUI streaming DSL (e.g., Heading("Title")\nMetric("Latency", "38", "ms"))
  const dslLines = extractCompleteDslLines(trimmedCode);
  if (dslLines.length > 0) {
    const firstLine = dslLines.split('\n')[0] ?? '';
    const titleMatch = firstLine.match(/\(\s*["']([^"']+)["']/);
    return {
      title: titleMatch?.[1]?.trim() || 'Prism Surface',
      template: 'ui-tree',
      report: dslLines as unknown as Record<string, unknown>,
      size: 'inline',
    };
  }

  return null;
}

function closePartialJson(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;

  const stack: string[] = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]!;
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      stack.push('}');
    } else if (ch === '[') {
      stack.push(']');
    } else if ((ch === '}' || ch === ']') && stack.length > 0) {
      stack.pop();
    }
  }

  let candidate = trimmed;
  if (inString) {
    if (escaped) candidate = candidate.slice(0, -1);
    candidate += '"';
  }
  candidate = candidate.replace(/[,:\s]+$/, '');
  while (stack.length > 0) {
    candidate += stack.pop();
  }
  return candidate;
}

export function tryParsePartialPrismFence(
  language: string,
  code: string,
): RichWidgetSpecPayload | null {
  if (!isPrismFenceLanguage(language)) {
    return null;
  }
  const trimmed = code.trim();
  if (!trimmed) return null;

  // Incremental line-by-line OpenUI DSL streaming buffer
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    const completeLines = extractCompleteDslLines(trimmed);
    if (!completeLines) return null;
    return tryParsePrismFence(language, completeLines);
  }

  const exact = tryParsePrismFence(language, trimmed);
  if (exact) return exact;
  const closed = closePartialJson(trimmed);
  if (!closed) return null;
  const partial = tryParsePrismFence(language, closed);
  if (!partial || !partial.template || partial.widgetCode) return null;
  return partial;
}

const LONG_CODE_BLOCK_LINES = 24;

interface JsonTreeNodeProps {
  readonly name?: string;
  readonly value: unknown;
  readonly depth?: number;
}

const JsonTreeNode: React.FC<JsonTreeNodeProps> = ({ name, value, depth = 0 }) => {
  const [open, setOpen] = useState(depth < 2);
  const isArray = Array.isArray(value);
  const isObject = typeof value === 'object' && value !== null;

  if (!isObject) {
    const rendered =
      typeof value === 'string'
        ? `"${value}"`
        : value === null
          ? 'null'
          : String(value);
    return (
      <div className="flex items-baseline gap-1.5 py-0.5 font-mono text-[12px] leading-[19px]">
        {name !== undefined && (
          <span className="text-zv-secondary shrink-0">{name}:</span>
        )}
        <span className="text-zv-code-plain break-all">{rendered}</span>
      </div>
    );
  }

  const entries = isArray
    ? value.map((item, idx): readonly [string, unknown] => [String(idx), item])
    : Object.entries(value as Record<string, unknown>);
  const bracketOpen = isArray ? '[' : '{';
  const bracketClose = isArray ? ']' : '}';

  return (
    <div className="font-mono text-[12px] leading-[19px]">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1 py-0.5 text-left text-zv-muted hover:text-zv-primary cursor-pointer"
      >
        <Icon
          name={open ? 'chrome.chevron-down' : 'chrome.chevron-right'}
          size={11}
        />
        {name !== undefined && (
          <span className="text-zv-secondary font-medium">{name}:</span>
        )}
        <span>{bracketOpen}</span>
        {!open && (
          <span className="text-[11px] text-zv-muted">
            {entries.length} {bracketClose}
          </span>
        )}
      </button>
      {open && (
        <div className="pl-4 border-l border-zv-line/60 ml-1.5">
          {entries.map(([key, child]) => (
            <JsonTreeNode key={key} name={key} value={child} depth={depth + 1} />
          ))}
          <div className="text-zv-muted py-0.5">{bracketClose}</div>
        </div>
      )}
    </div>
  );
};

function resolveHostPreviewThemeTokens(): {
  readonly bgEditor: string;
  readonly textPrimary: string;
  readonly border: string;
} {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { bgEditor: '#ffffff', textPrimary: '#18181b', border: '#e4e4e7' };
  }
  const root = document.documentElement;
  const isDark = root.classList.contains('dark') || root.getAttribute('data-theme') === 'dark';
  const style = window.getComputedStyle(root);
  const readVar = (names: readonly string[], fallback: string): string => {
    for (const name of names) {
      const value = style.getPropertyValue(name).trim();
      if (value) return value;
    }
    return fallback;
  };
  return {
    bgEditor: readVar(['--zv-surface', '--zv-canvas'], isDark ? '#111318' : '#ffffff'),
    textPrimary: readVar(['--zv-primary', '--zv-text-primary'], isDark ? '#eceef2' : '#18181b'),
    border: readVar(['--zv-line', '--zv-border'], isDark ? '#272a33' : '#e4e4e7'),
  };
}

interface RichCodeBlockProps {
  readonly language: string;
  readonly code: string;
  readonly renderCodeContent?: ((props: RichCodeBlockSlotProps) => React.ReactNode) | undefined;
  readonly onOpenCodeInStudio?: ((payload: { readonly language: string; readonly code: string }) => void) | undefined;
  readonly onOpenCodeInBrowser?: ((payload: { readonly language: string; readonly code: string }) => void) | undefined;
}

const RichCodeBlock: React.FC<RichCodeBlockProps> = ({
  language,
  code,
  renderCodeContent,
  onOpenCodeInStudio,
  onOpenCodeInBrowser,
}) => {
  const t = useTranslator();
  const [copied, setCopied] = useState(false);
  const [isWrapped, setIsWrapped] = useState(true);
  const [isExpanded, setIsExpanded] = useState(false);
  const [viewMode, setViewMode] = useState<'raw' | 'tree' | 'preview'>('raw');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [moreMenuPos, setMoreMenuPos] = useState<{ readonly top: number; readonly left: number } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const morePopoverRef = useRef<HTMLDivElement | null>(null);

  const lineCount = useMemo(() => code.split('\n').length, [code]);
  const isLongBlock = lineCount > LONG_CODE_BLOCK_LINES;

  const isPreviewableHtml = useMemo(() => {
    const normalizedLang = language.trim().toLowerCase();
    return (normalizedLang === 'html' || normalizedLang === 'htm') && code.trim().length > 0;
  }, [code, language]);

  const previewHtmlDocument = useMemo(() => {
    if (!isPreviewableHtml || (viewMode !== 'preview' && !isFullscreen)) return '';
    return injectThemePrelude(code, resolveHostPreviewThemeTokens());
  }, [code, isFullscreen, isPreviewableHtml, viewMode]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const updatePosition = () => {
      const btn = moreBtnRef.current;
      if (!btn || typeof window === 'undefined') return;
      const rect = btn.getBoundingClientRect();
      const menuWidth = 208;
      const margin = 12;
      const preferredLeft = rect.right + 8;
      const fitsRight = preferredLeft + menuWidth + margin <= window.innerWidth;
      const left = fitsRight
        ? preferredLeft
        : Math.max(margin, rect.right - menuWidth);
      const top = fitsRight
        ? Math.max(margin, rect.top - 4)
        : Math.max(margin, rect.top - 120);
      setMoreMenuPos({ top, left });
    };
    updatePosition();
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(target) &&
        (!morePopoverRef.current || !morePopoverRef.current.contains(target))
      ) {
        setMoreMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreMenuOpen(false);
    };
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreMenuOpen]);

  useEffect(() => {
    if (!isFullscreen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsFullscreen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen]);

  const parsedJson = useMemo((): { readonly valid: boolean; readonly data: unknown } => {
    const trimmed = code.trim();
    const looksLikeJson =
      language.toLowerCase() === 'json' ||
      trimmed.startsWith('{') ||
      trimmed.startsWith('[');
    if (!looksLikeJson || trimmed.length === 0) {
      return { valid: false, data: undefined };
    }
    try {
      return { valid: true, data: JSON.parse(trimmed) as unknown };
    } catch {
      return { valid: false, data: undefined };
    }
  }, [code, language]);

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(code);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const wrapLabel = isWrapped ? t('chat.code.disableWrap') : t('chat.code.enableWrap');

  return (
    <div
      className="my-3 rounded-2xl border border-zv-line-subtle/90 overflow-hidden bg-zv-surface shadow-zv-sm group/code"
      data-testid="markdown-code-block"
    >
      <div className="h-9 px-3 bg-zv-raised/70 border-b border-zv-line-subtle/80 flex items-center justify-between gap-2 text-[11px] text-zv-muted select-none sticky top-0 z-10">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-[10.5px] text-zv-secondary font-medium lowercase tracking-tight">
            {language || 'text'}
          </span>
          {isPreviewableHtml && (
            <div
              className="inline-flex items-center rounded-full border border-zv-line-subtle/80 bg-zv-sunken/70 p-0.5"
              data-testid="code-block-preview-toggle"
            >
              <button
                type="button"
                data-testid="code-block-mode-code"
                onClick={() => setViewMode('raw')}
                className={`px-2 py-0.5 rounded-full text-[10.5px] leading-none transition-all cursor-pointer ${
                  viewMode !== 'preview'
                    ? 'bg-zv-surface text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('chat.embed.code')}
              </button>
              <button
                type="button"
                data-testid="code-block-mode-preview"
                onClick={() => setViewMode('preview')}
                className={`px-2 py-0.5 rounded-full text-[10.5px] leading-none transition-all cursor-pointer ${
                  viewMode === 'preview'
                    ? 'bg-zv-surface text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('chat.embed.preview')}
              </button>
            </div>
          )}
        </div>
        <div className="flex items-center gap-1">
          {parsedJson.valid && (
            <button
              type="button"
              data-testid="code-block-json-toggle"
              onClick={() => setViewMode((prev) => (prev === 'raw' ? 'tree' : 'raw'))}
              className="px-1.5 py-0.5 hover:text-zv-primary transition-colors cursor-pointer text-[10.5px] rounded-md hover:bg-zv-hover"
            >
              {viewMode === 'raw' ? t('chat.code.tree') : t('chat.code.raw')}
            </button>
          )}
          {isLongBlock && viewMode !== 'preview' && (
            <button
              type="button"
              data-testid="code-block-expand-toggle"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="px-1.5 py-0.5 hover:text-zv-primary transition-colors cursor-pointer text-[10.5px] rounded-md hover:bg-zv-hover"
            >
              {isExpanded
                ? t('chat.code.collapse')
                : t('chat.code.expand', { lines: lineCount })}
            </button>
          )}
          {viewMode !== 'preview' && (
            <button
              type="button"
              onClick={() => setIsWrapped(!isWrapped)}
              className="p-1 hover:text-zv-primary transition-colors cursor-pointer text-zv-muted rounded-md hover:bg-zv-hover"
              title={wrapLabel}
              aria-label={wrapLabel}
            >
              <Icon name="chrome.list" size={12} />
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="px-1.5 py-1 hover:text-zv-primary transition-colors cursor-pointer flex items-center gap-1 text-[10.5px] rounded-md hover:bg-zv-hover"
            title={t('chat.code.copy')}
            aria-label={t('chat.code.copy')}
          >
            {copied ? (
              <Icon name="chrome.check" size={11} className="text-zv-success" />
            ) : (
              <Icon name="chrome.copy" size={11} />
            )}
            <span>{copied ? t('action.copied') : t('action.copy')}</span>
          </button>
          {isPreviewableHtml && (
            <div ref={moreMenuRef} className="relative">
              <button
                ref={moreBtnRef}
                type="button"
                data-testid="code-block-more-btn"
                onClick={() => setMoreMenuOpen((prev) => !prev)}
                aria-expanded={moreMenuOpen}
                aria-label={t('chat.selection.moreActions')}
                title={t('chat.selection.moreActions')}
                className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                <Icon name="chrome.dots" size={13} />
              </button>
              {moreMenuOpen &&
                moreMenuPos &&
                typeof document !== 'undefined' &&
                createPortal(
                  <div
                    ref={morePopoverRef}
                    data-testid="code-block-more-menu"
                    style={{ top: `${moreMenuPos.top}px`, left: `${moreMenuPos.left}px` }}
                    className="fixed z-[110] w-52 rounded-xl border border-zv-line bg-zv-surface/95 backdrop-blur-md p-1 shadow-zv-xl flex flex-col gap-0.5 text-[11.5px]"
                  >
                    {onOpenCodeInStudio && (
                      <button
                        type="button"
                        data-testid="code-block-open-studio"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onOpenCodeInStudio({ language: language || 'html', code });
                        }}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                      >
                        <Icon name="chrome.layout-sidebar-right" size={13} className="text-zv-muted shrink-0" />
                        <span className="truncate">{t('chat.diff.openInStudio')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="code-block-open-fullscreen"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setIsFullscreen(true);
                      }}
                      className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      <Icon name="chrome.maximize" size={13} className="text-zv-muted shrink-0" />
                      <span className="truncate">{t('chat.media.openPreview')}</span>
                    </button>
                    {onOpenCodeInBrowser && (
                      <button
                        type="button"
                        data-testid="code-block-open-browser"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onOpenCodeInBrowser({ language: language || 'html', code });
                        }}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                      >
                        <Icon name="chrome.arrow-up-right" size={13} className="text-zv-muted shrink-0" />
                        <span className="truncate">{t('commandPalette.action.openBrowser')}</span>
                      </button>
                    )}
                  </div>,
                  document.body,
                )}
            </div>
          )}
        </div>
      </div>
      <div className={isLongBlock && !isExpanded && viewMode !== 'preview' ? 'max-h-[320px] overflow-auto' : 'overflow-auto'}>
        {viewMode === 'preview' && isPreviewableHtml ? (
          <iframe
            data-testid="code-block-html-preview"
            title={t('chat.embed.preview')}
            sandbox="allow-scripts"
            srcDoc={previewHtmlDocument}
            className="w-full h-[280px] border-0 bg-zv-surface block"
          />
        ) : viewMode === 'tree' && parsedJson.valid ? (
          <div className="p-3 bg-zv-code" data-testid="code-block-json-tree">
            <JsonTreeNode value={parsedJson.data} />
          </div>
        ) : renderCodeContent ? (
          <div className="bg-zv-code">
            {renderCodeContent({ language: language || 'plaintext', code, isWrapped })}
          </div>
        ) : (
          <pre
            className={`p-3 bg-zv-code font-mono text-[12px] leading-[20px] text-zv-code-plain m-0 ${
              isWrapped ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
            }`}
          >
            <code>{code}</code>
          </pre>
        )}
      </div>

      {isFullscreen && isPreviewableHtml && (
        <div
          data-testid="code-block-fullscreen-modal"
          className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-sm flex items-center justify-center p-6"
          onClick={() => setIsFullscreen(false)}
        >
          <div
            className="w-full max-w-5xl h-[82vh] rounded-2xl border border-zv-line bg-zv-surface shadow-zv-xl overflow-hidden flex flex-col"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="h-10 px-4 border-b border-zv-line-subtle bg-zv-raised/80 flex items-center justify-between text-xs">
              <span className="font-medium text-zv-primary">{t('chat.embed.preview')}</span>
              <button
                type="button"
                data-testid="code-block-fullscreen-close"
                onClick={() => setIsFullscreen(false)}
                aria-label={t('action.close')}
                className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                <Icon name="chrome.x" size={14} />
              </button>
            </div>
            <iframe
              title={t('chat.embed.preview')}
              sandbox="allow-scripts"
              srcDoc={previewHtmlDocument}
              className="flex-1 w-full border-0 bg-zv-surface block"
            />
          </div>
        </div>
      )}
    </div>
  );
};

function extractBalancedParenTarget(
  input: string,
  startAfterOpenParen: number,
): { readonly target: string; readonly endIndex: number } | null {
  let depth = 0;
  for (let idx = startAfterOpenParen; idx < input.length; idx += 1) {
    const ch = input[idx];
    if (ch === '\n' || ch === '\r') {
      return null;
    }
    if (ch === '(') {
      depth += 1;
      continue;
    }
    if (ch === ')') {
      if (depth > 0) {
        depth -= 1;
        continue;
      }
      const target = input.slice(startAfterOpenParen, idx).trim();
      if (!target) {
        return null;
      }
      return { target, endIndex: idx + 1 };
    }
  }
  return null;
}

function matchLeadingMarkdownImage(
  input: string,
): { readonly alt: string; readonly url: string; readonly title?: string | undefined; readonly rawLength: number } | null {
  const header = input.match(/^!\[([^\]\n]*)\]\(/);
  if (!header) return null;
  const parsed = extractBalancedParenTarget(input, header[0].length);
  if (!parsed) return null;
  const destination = parseMarkdownDestination(parsed.target);
  if (!destination) return null;
  return {
    alt: header[1] ?? '',
    url: destination.url,
    title: destination.title,
    rawLength: parsed.endIndex,
  };
}

function matchStandaloneMarkdownImage(
  line: string,
): { readonly alt: string; readonly url: string; readonly title?: string | undefined } | null {
  const trimmed = line.trim();
  const matched = matchLeadingMarkdownImage(trimmed);
  if (!matched || matched.rawLength !== trimmed.length) {
    return null;
  }
  return { alt: matched.alt, url: matched.url, title: matched.title };
}

function matchLeadingMarkdownLink(
  input: string,
): { readonly label: string; readonly url: string; readonly title?: string | undefined; readonly rawLength: number } | null {
  const header = input.match(/^\[([^\]\n]+)\]\(/);
  if (!header || !header[1]) return null;
  const parsed = extractBalancedParenTarget(input, header[0].length);
  if (!parsed) return null;
  const destination = parseMarkdownDestination(parsed.target);
  if (!destination) return null;
  return {
    label: header[1],
    url: destination.url,
    title: destination.title,
    rawLength: parsed.endIndex,
  };
}

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

const WAVEFORM_BAR_HEIGHTS = [
  32, 55, 78, 45, 90, 62, 40, 85, 95, 50, 70, 38,
  82, 65, 48, 92, 58, 42, 76, 60, 88, 52, 68, 36,
] as const;

interface InlineAudioPillProps {
  readonly src: string;
  readonly name?: string | undefined;
}

const InlineAudioPill: React.FC<InlineAudioPillProps> = ({ src, name }) => {
  const t = useTranslator();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLSpanElement | null>(null);
  const isScrubbingRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setIsMuted(el.muted);
  };

  const seekToRatio = (ratio: number) => {
    const el = audioRef.current;
    if (!el) return;
    const clampedRatio = Math.max(0, Math.min(1, ratio));
    const effectiveDuration =
      Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    if (effectiveDuration > 0) {
      const nextTime = clampedRatio * effectiveDuration;
      el.currentTime = nextTime;
      setCurrentTime(nextTime);
    }
  };

  const seekToClientX = (clientX: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    seekToRatio((clientX - rect.left) / rect.width);
  };

  const handleTrackKeyDown = (event: React.KeyboardEvent<HTMLSpanElement>) => {
    const effectiveDuration = duration > 0 ? duration : 100;
    const step = Math.max(1, effectiveDuration * 0.05);
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      seekToRatio((currentTime + step) / effectiveDuration);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      seekToRatio((currentTime - step) / effectiveDuration);
    } else if (event.key === 'Home') {
      event.preventDefault();
      seekToRatio(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      seekToRatio(1);
    }
  };

  const progressRatio = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

  return (
    <span
      data-testid="chat-inline-audio"
      className="my-1 inline-flex items-center gap-2.5 rounded-full border border-zv-line-subtle/70 bg-zv-raised/50 px-3 py-1.5 text-[12px] text-zv-primary max-w-sm align-middle"
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-zv-overlay text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        aria-label={isPlaying ? t('chat.media.pause') : t('chat.media.play')}
      >
        <Icon name={isPlaying ? 'chrome.player-stop' : 'chrome.player-play'} size={11} />
      </button>
      <span className="flex min-w-[120px] flex-1 flex-col gap-1">
        {name ? (
          <span className="truncate text-[11px] font-medium text-zv-secondary leading-none">
            {name}
          </span>
        ) : null}
        <span
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label={name ? `${name} waveform` : 'Audio waveform'}
          aria-valuemin={0}
          aria-valuemax={duration || 100}
          aria-valuenow={currentTime}
          onClick={(e) => seekToClientX(e.clientX)}
          onPointerDown={(e) => {
            isScrubbingRef.current = true;
            seekToClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (isScrubbingRef.current) {
              seekToClientX(e.clientX);
            }
          }}
          onPointerUp={() => {
            isScrubbingRef.current = false;
          }}
          onPointerCancel={() => {
            isScrubbingRef.current = false;
          }}
          onKeyDown={handleTrackKeyDown}
          className="flex h-5 w-full cursor-pointer items-center gap-[2px] select-none focus:outline-none"
        >
          {WAVEFORM_BAR_HEIGHTS.map((heightPct, barIdx) => {
            const barThreshold = (barIdx + 1) / WAVEFORM_BAR_HEIGHTS.length;
            const isActive = progressRatio > 0 && (barIdx === 0 || progressRatio >= barThreshold - 1e-6);
            return (
              <span
                key={barIdx}
                className={`w-1 flex-1 rounded-full transition-colors ${
                  isActive ? 'bg-zv-primary' : 'bg-zv-line/65'
                }`}
                style={{ height: `${heightPct}%` }}
              />
            );
          })}
        </span>
      </span>
      <span className="font-mono text-[10.5px] text-zv-muted tabular-nums shrink-0">
        {formatAudioTime(currentTime)} / {formatAudioTime(duration)}
      </span>
      <button
        type="button"
        onClick={toggleMute}
        className="flex size-5 shrink-0 items-center justify-center rounded-full text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
        aria-label={isMuted ? t('codex.studio.unmuteAudio') : t('codex.studio.muteAudio')}
      >
        <Icon name={isMuted ? 'chrome.volume-off' : 'chrome.volume'} size={12} />
      </button>
    </span>
  );
};

const FILE_PILL_TONE_CLASS: Readonly<Record<FileTypeTone, string>> = {
  neutral: 'text-zv-muted',
  accent: 'text-zv-accent',
  success: 'text-zv-success',
  warning: 'text-zv-warning',
  danger: 'text-zv-danger',
};

function safeHttpHost(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

function matchLeadingLinkedMarkdownImage(
  text: string,
): { readonly alt: string; readonly imageUrl: string; readonly sourceUrl: string; readonly rawLength: number } | null {
  if (!text.startsWith('[![')) return null;
  const image = matchLeadingMarkdownImage(text.slice(1));
  if (!image) return null;

  let cursor = 1 + image.rawLength;
  if (text[cursor] !== ']') return null;
  cursor += 1;
  if (text[cursor] !== '(') return null;

  const source = extractBalancedParenTarget(text, cursor + 1);
  if (!source) return null;
  const destination = parseMarkdownDestination(source.target);
  if (!destination) return null;

  return {
    alt: image.alt || image.title || '',
    imageUrl: image.url,
    sourceUrl: destination.url,
    rawLength: source.endIndex,
  };
}

function matchStandaloneLinkedMarkdownImage(
  line: string,
): { readonly alt: string; readonly imageUrl: string; readonly sourceUrl: string } | null {
  const trimmed = line.trim();
  const matched = matchLeadingLinkedMarkdownImage(trimmed);
  if (!matched || matched.rawLength !== trimmed.length) return null;
  return {
    alt: matched.alt,
    imageUrl: matched.imageUrl,
    sourceUrl: matched.sourceUrl,
  };
}

interface InlineLinkChipProps {
  readonly label: string;
  readonly url: string;
  readonly onOpenUrl?: ((url: string) => void) | undefined;
  readonly resolveFaviconUrl?: ((url: string) => Promise<string | null>) | undefined;
  readonly resolveLinkPreview?: ((url: string) => Promise<RichLinkPreviewMetadata | null>) | undefined;
}

const InlineLinkChip: React.FC<InlineLinkChipProps> = ({
  label,
  url,
  onOpenUrl,
  resolveFaviconUrl,
  resolveLinkPreview,
}) => {
  const t = useTranslator();
  const [faviconUrl, setFaviconUrl] = useState<string | null>(null);
  const [faviconFailed, setFaviconFailed] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [placement, setPlacement] = useState<'top' | 'bottom'>('top');
  const [imgFailed, setImgFailed] = useState(false);
  const [preview, setPreview] = useState<RichLinkPreviewMetadata | null | undefined>(undefined);
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const host = safeHttpHost(url);

  useEffect(() => {
    if (!host || !resolveFaviconUrl) return;
    let cancelled = false;
    void resolveFaviconUrl(url).then((resolved) => {
      if (!cancelled && resolved) {
        setFaviconUrl(resolved);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [url, host, resolveFaviconUrl]);

  useEffect(() => {
    return () => {
      if (openTimerRef.current) clearTimeout(openTimerRef.current);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const scheduleOpen = () => {
    if (!host) return;
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (isPreviewOpen) return;
    openTimerRef.current = setTimeout(() => {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (rect && rect.top < 290) {
        setPlacement('bottom');
      } else {
        setPlacement('top');
      }
      setIsPreviewOpen(true);
      if (preview === undefined && resolveLinkPreview) {
        void resolveLinkPreview(url)
          .then((meta) => setPreview(meta))
          .catch(() => setPreview(null));
      }
    }, 220);
  };

  const scheduleClose = () => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    closeTimerRef.current = setTimeout(() => {
      setIsPreviewOpen(false);
    }, 160);
  };

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (onOpenUrl && host) {
      event.preventDefault();
      onOpenUrl(url);
    }
  };

  const resolvedFavicon = preview?.faviconUrl || faviconUrl;
  const effectiveFavicon = faviconFailed ? null : resolvedFavicon;
  const resolvedHost = preview?.host || host || url;

  useEffect(() => {
    setFaviconFailed(false);
  }, [resolvedFavicon]);

  return (
    <span
      ref={anchorRef}
      className="relative inline-flex items-baseline"
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
    >
      <a
        href={url}
        target={host ? '_blank' : undefined}
        rel={host ? 'noopener noreferrer' : undefined}
        onClick={handleClick}
        data-testid="inline-web-link"
        className="inline-flex items-center gap-1.5 align-[-2px] leading-snug font-medium text-zv-accent hover:underline underline-offset-2"
      >
        <span
          className={`inline-flex items-center justify-center size-4 shrink-0 ${
            effectiveFavicon ? 'rounded-[4px] bg-white/85 p-[1.5px]' : ''
          }`}
        >
          {effectiveFavicon ? (
            <img
              src={effectiveFavicon}
              alt=""
              onError={() => setFaviconFailed(true)}
              className="size-full rounded-[2px] object-contain block"
            />
          ) : (
            <Icon name="chrome.link" size={13} className="text-zv-accent/80" />
          )}
        </span>
        <span>{label}</span>
      </a>

      {isPreviewOpen && host ? (
        <span
          role="tooltip"
          data-testid="inline-link-preview-card"
          onMouseEnter={scheduleOpen}
          onMouseLeave={scheduleClose}
          className={`absolute left-0 z-50 w-[310px] rounded-xl border border-zv-line bg-zv-surface shadow-zv-xl overflow-hidden text-left animate-in fade-in zoom-in-95 duration-150 ${
            placement === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
        >
          <span className="flex items-center justify-between gap-2 px-3 py-2 border-b border-zv-line/70 bg-zv-raised/70">
            <span className="flex items-center gap-1.5 min-w-0">
              {effectiveFavicon ? (
                <span className="inline-flex items-center justify-center size-4 rounded-[4px] bg-white/85 p-[1.5px] shrink-0">
                  <img
                    src={effectiveFavicon}
                    alt=""
                    onError={() => setFaviconFailed(true)}
                    className="size-full rounded-[2px] object-contain block"
                  />
                </span>
              ) : (
                <Icon name="chrome.link" size={12} className="text-zv-muted shrink-0" />
              )}
              <span className="text-[11px] font-medium text-zv-secondary truncate">{resolvedHost}</span>
            </span>
            <span className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="inline-link-preview-copy"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(url).catch(() => undefined);
                  }
                  setCopiedUrl(true);
                  if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                  copyTimerRef.current = setTimeout(() => setCopiedUrl(false), 1600);
                }}
                title={copiedUrl ? t('action.copied') : t('action.copy')}
                aria-label={copiedUrl ? t('action.copied') : t('action.copy')}
                className="inline-flex items-center justify-center size-6 rounded-md text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              >
                <Icon name={copiedUrl ? 'chrome.check' : 'chrome.copy'} size={12} />
              </button>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleClick}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors shrink-0"
              >
                <span>{t('action.open')}</span>
                <Icon name="chrome.arrow-up-right" size={11} />
              </a>
            </span>
          </span>

          {preview?.imageUrl && !imgFailed ? (
            <span className="block w-full h-[140px] bg-zv-sunken overflow-hidden border-b border-zv-line/60">
              <img
                src={preview.imageUrl}
                alt={preview.title || label}
                decoding="async"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover block"
              />
            </span>
          ) : null}

          <span className="block px-3 py-2.5 space-y-1">
            <span className="block text-[12.5px] font-semibold text-zv-primary leading-snug line-clamp-2">
              {preview?.title || label}
            </span>
            {preview === undefined && resolveLinkPreview ? (
              <span className="block text-[11px] text-zv-muted">...</span>
            ) : preview?.description ? (
              <span className="block text-[11.5px] text-zv-muted leading-relaxed line-clamp-2">
                {preview.description}
              </span>
            ) : (
              <span className="block text-[11px] text-zv-muted truncate">{url}</span>
            )}
          </span>
        </span>
      ) : null}
    </span>
  );
};

interface InlineFilePillProps {
  readonly attachment: ChatAttachment;
  readonly downloadFileLabel: string;
  readonly openInFilesLabel: string;
  readonly openExternalLabel: string;
  readonly onOpenInFiles?: ((filePath: string) => void) | undefined;
  readonly onOpenFileExternal?: ((filePath: string) => void) | undefined;
}

const InlineFilePill: React.FC<InlineFilePillProps> = ({
  attachment,
  downloadFileLabel,
  openInFilesLabel,
  openExternalLabel,
  onOpenInFiles,
  onOpenFileExternal,
}) => {
  const src = resolveAttachmentSource(attachment);
  const formattedSize = formatAttachmentSize(attachment.sizeBytes);
  const descriptor = describeFileType(attachment.name);
  const iconToneClass = FILE_PILL_TONE_CLASS[descriptor.tone];
  return (
    <span
      data-testid="chat-inline-file-pill"
      className="inline-flex items-center gap-2 rounded-full border border-zv-line-subtle/80 bg-zv-raised/70 px-3 py-1 text-[12px] text-zv-primary hover:border-zv-line hover:bg-zv-hover transition-colors align-middle"
    >
      <Icon name={descriptor.icon} size={13} className={`${iconToneClass} shrink-0`} />
      {attachment.filePath && onOpenInFiles ? (
        <button
          type="button"
          onClick={() => onOpenInFiles(attachment.filePath!)}
          title={openInFilesLabel}
          data-testid="chat-inline-file-open"
          className="max-w-[220px] truncate font-medium hover:text-zv-accent hover:underline cursor-pointer text-left"
        >
          {attachment.name}
        </button>
      ) : (
        <span className="max-w-[220px] truncate font-medium">{attachment.name}</span>
      )}
      {formattedSize ? (
        <span className="font-mono text-[10.5px] text-zv-muted shrink-0">{formattedSize}</span>
      ) : null}
      {attachment.filePath && onOpenFileExternal ? (
        <button
          type="button"
          onClick={() => onOpenFileExternal(attachment.filePath!)}
          title={openExternalLabel}
          aria-label={openExternalLabel}
          data-testid="chat-inline-file-open-external"
          className="ml-0.5 flex size-5 items-center justify-center rounded-full text-zv-muted hover:bg-zv-overlay hover:text-zv-primary transition-colors cursor-pointer"
        >
          <Icon name="chrome.arrow-up-right" size={12} />
        </button>
      ) : null}
      {src ? (
        <a
          href={src}
          download={attachment.name}
          target="_blank"
          rel="noopener noreferrer"
          title={downloadFileLabel}
          aria-label={downloadFileLabel}
          className="ml-0.5 flex size-5 items-center justify-center rounded-full text-zv-muted hover:bg-zv-overlay hover:text-zv-primary transition-colors"
        >
          <Icon name="chrome.download" size={12} />
        </a>
      ) : null}
    </span>
  );
};

interface InlineImageWithActionsProps {
  readonly src: string;
  readonly alt: string;
  readonly name?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly filePath?: string | undefined;
  readonly sourceUrl?: string | undefined;
  readonly sourceTitle?: string | undefined;
  readonly openPreviewLabel: string;
  readonly onOpenImage: (item: MediaLightboxItem) => void;
  readonly onOpenInFiles?: ((filePath: string) => void) | undefined;
  readonly resolveFaviconUrl?: ((url: string) => Promise<string | null>) | undefined;
}

interface ParsedLocalFileRef {
  readonly filePath: string;
  readonly lineRange?: string;
}

export function parseLocalFileReference(url: string): ParsedLocalFileRef | undefined {
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('data:') ||
    lower.startsWith('blob:')
  ) {
    return undefined;
  }

  let body = trimmed.startsWith('file://') ? trimmed.slice(7) : trimmed;
  let lineRange: string | undefined;
  const hashIdx = body.indexOf('#');
  if (hashIdx >= 0) {
    const hash = body.slice(hashIdx + 1).trim();
    if (/^L\d+(?:-L?\d+)?$/i.test(hash)) {
      lineRange = hash;
    }
    body = body.slice(0, hashIdx);
  }

  try {
    body = decodeURIComponent(body);
  } catch {
    // Keep raw path if percent-encoding is malformed.
  }

  // Normalize Windows file:///C:/... -> C:/...
  if (/^\/[a-zA-Z]:[\\/]/.test(body)) {
    body = body.slice(1);
  }

  if (!body.trim()) return undefined;
  return {
    filePath: body.trim(),
    ...(lineRange ? { lineRange } : {}),
  };
}

function inferLocalFilePath(url: string): string | undefined {
  return parseLocalFileReference(url)?.filePath;
}

const INLINE_FILE_TONE_CLASS: Readonly<Record<FileTypeTone, string>> = {
  accent: 'text-zv-accent',
  success: 'text-zv-success',
  warning: 'text-zv-warning',
  danger: 'text-zv-danger',
  neutral: 'text-zv-secondary',
};

const InlineFileLinkChip: React.FC<{
  readonly label: string;
  readonly filePath: string;
  readonly lineRange?: string | undefined;
  readonly onOpenInFiles?: ((filePath: string) => void) | undefined;
}> = ({ label, filePath, lineRange, onOpenInFiles }) => {
  const fileMeta = describeFileType(filePath || label);
  const toneClass = INLINE_FILE_TONE_CLASS[fileMeta.tone];
  const fullTarget = lineRange ? `${filePath}#${lineRange}` : filePath;

  return (
    <button
      type="button"
      data-testid="inline-file-link"
      onClick={() => onOpenInFiles?.(filePath)}
      title={fullTarget}
      className="inline-flex items-center gap-1.5 align-[-2px] leading-snug font-medium text-zv-accent hover:underline underline-offset-2 transition-colors cursor-pointer"
    >
      <span className="inline-flex items-center justify-center size-4 shrink-0">
        <Icon name={fileMeta.icon} size={14} stroke={1.65} className={toneClass} />
      </span>
      <span>{label}</span>
      {lineRange && (
        <span className="text-[10.5px] font-mono font-normal text-zv-muted">{`:${lineRange}`}</span>
      )}
    </button>
  );
};

type SemanticHighlightTone = 'default' | 'accent' | 'success' | 'warning' | 'danger' | 'violet';

const SEMANTIC_HIGHLIGHT_CLASSES: Readonly<Record<SemanticHighlightTone, string>> = {
  default: 'bg-zv-raised/90 text-zv-primary font-medium rounded-md px-1.5 py-[1px]',
  warning: 'bg-zv-raised/90 text-zv-warning rounded-md px-1.5 py-[1px]',
  accent: 'bg-zv-raised/90 text-zv-accent rounded-md px-1.5 py-[1px]',
  success: 'bg-zv-raised/90 text-zv-success rounded-md px-1.5 py-[1px]',
  danger: 'bg-zv-raised/90 text-zv-danger rounded-md px-1.5 py-[1px]',
  violet: 'bg-zv-raised/90 text-zv-violet rounded-md px-1.5 py-[1px]',
};

function resolveSemanticHighlight(raw: string): {
  readonly tone: SemanticHighlightTone;
  readonly text: string;
} {
  const toneMatch = raw.match(/^(accent|info|success|warning|warn|danger|violet):(.+)$/i);
  if (!toneMatch || !toneMatch[1] || !toneMatch[2]) {
    return { tone: 'default', text: raw };
  }
  const key = toneMatch[1].toLowerCase();
  const mapped: SemanticHighlightTone =
    key === 'info'
      ? 'accent'
      : key === 'warn'
        ? 'warning'
        : (key as SemanticHighlightTone);
  return { tone: mapped, text: toneMatch[2].trimStart() };
}

const InlineImageWithActions: React.FC<InlineImageWithActionsProps> = ({
  src,
  alt,
  name,
  mimeType,
  filePath,
  sourceUrl,
  sourceTitle,
  openPreviewLabel,
  onOpenImage,
  onOpenInFiles,
  resolveFaviconUrl,
}) => {
  const t = useTranslator();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [proxyFallback, setProxyFallback] = useState(false);
  const [faviconUrl, setFaviconUrl] = useState<string | null>(null);
  const sourceHost = safeHttpHost(sourceUrl);
  const resolvedSrc =
    proxyFallback && /^https?:\/\//i.test(src)
      ? `/api/domain/surface/web/media-proxy?url=${encodeURIComponent(src)}`
      : src;

  useEffect(() => {
    setFailed(false);
    setProxyFallback(false);
  }, [src]);

  useEffect(() => {
    if (!sourceUrl || !sourceHost || !resolveFaviconUrl) {
      setFaviconUrl(null);
      return;
    }
    let cancelled = false;
    void resolveFaviconUrl(sourceUrl).then((resolved) => {
      if (!cancelled && resolved) {
        setFaviconUrl(resolved);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [sourceUrl, sourceHost, resolveFaviconUrl]);

  const handleCopyUrl = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        void navigator.clipboard.writeText(src);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    },
    [src],
  );

  const downloadName = name || alt || 'image';

  if (failed) {
    return null;
  }

  return (
    <span className="group/media relative inline-block my-1.5 align-top">
      <button
        type="button"
        onClick={() =>
          onOpenImage({
            src,
            alt,
            name,
            mimeType,
            sourceUrl,
            sourceTitle: sourceTitle ?? sourceHost,
            faviconUrl: faviconUrl ?? undefined,
          })
        }
        title={openPreviewLabel}
        aria-label={alt || openPreviewLabel}
        data-testid="chat-inline-image"
        className="block overflow-hidden rounded-xl bg-transparent transition-opacity hover:opacity-95 cursor-zoom-in"
      >
        <img
          src={resolvedSrc}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => {
            if (!proxyFallback && /^https?:\/\//i.test(src)) {
              setProxyFallback(true);
            } else {
              setFailed(true);
            }
          }}
          className={
            sourceUrl
              ? 'max-h-[172px] max-w-[290px] sm:max-w-[336px] w-auto rounded-xl border border-zv-line-subtle/60 object-cover block shadow-zv-sm'
              : 'max-h-[220px] w-auto max-w-full rounded-xl object-contain block'
          }
        />
      </button>
      {!sourceUrl && (
        <span
          className="absolute top-2 right-2 z-10 flex items-center gap-0.5 rounded-full border border-zv-line bg-zv-surface/90 backdrop-blur-sm px-1.5 py-0.5 shadow-zv-sm opacity-0 group-hover/media:opacity-100 focus-within:opacity-100 transition-opacity"
          data-testid="chat-inline-image-actions"
        >
          <button
            type="button"
            onClick={handleCopyUrl}
            title={copied ? t('action.copied') : t('chat.media.copyUrl')}
            aria-label={copied ? t('action.copied') : t('chat.media.copyUrl')}
            className="flex size-5 items-center justify-center rounded-full text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            {copied ? (
              <Icon name="chrome.check" size={11} className="text-zv-success" />
            ) : (
              <Icon name="chrome.copy" size={11} />
            )}
          </button>
          <a
            href={src}
            download={downloadName}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => event.stopPropagation()}
            title={t('chat.media.downloadFile')}
            aria-label={t('chat.media.downloadFile')}
            className="flex size-5 items-center justify-center rounded-full text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors"
          >
            <Icon name="chrome.download" size={11} />
          </a>
          {filePath && onOpenInFiles ? (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onOpenInFiles(filePath);
              }}
              title={t('chat.media.openInFiles')}
              aria-label={t('chat.media.openInFiles')}
              data-testid="chat-inline-image-open-files"
              className="flex size-5 items-center justify-center rounded-full text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            >
              <Icon name="chrome.folder-open" size={11} />
            </button>
          ) : null}
        </span>
      )}
    </span>
  );
};

interface CompactGalleryEntry {
  readonly src: string;
  readonly alt: string;
  readonly sourceUrl?: string | undefined;
}

const CompactWebMediaGallery: React.FC<{
  readonly entries: readonly CompactGalleryEntry[];
  readonly openPreviewLabel: string;
  readonly onOpenImage: (item: MediaLightboxItem) => void;
}> = ({ entries, openPreviewLabel, onOpenImage }) => {
  const [failedSrcs, setFailedSrcs] = useState<ReadonlySet<string>>(() => new Set());
  const [proxiedSrcs, setProxiedSrcs] = useState<ReadonlySet<string>>(() => new Set());

  const handleTileError = useCallback((src: string) => {
    if (/^https?:\/\//i.test(src) && !proxiedSrcs.has(src)) {
      setProxiedSrcs((prev) => {
        if (prev.has(src)) return prev;
        const next = new Set(prev);
        next.add(src);
        return next;
      });
      return;
    }
    setFailedSrcs((prev) => {
      if (prev.has(src)) return prev;
      const next = new Set(prev);
      next.add(src);
      return next;
    });
  }, [proxiedSrcs]);

  const validEntries = entries.filter((entry) => !failedSrcs.has(entry.src));
  if (validEntries.length === 0) {
    return null;
  }

  const visible = validEntries.slice(0, 3);
  const isBento = visible.length >= 3;
  const isSingle = visible.length === 1;
  const extraCount = validEntries.length > 3 ? validEntries.length - 3 : 0;

  const lightboxGallery: MediaLightboxItem[] = validEntries.map((entry) => ({
    src: entry.src,
    alt: entry.alt,
    sourceUrl: entry.sourceUrl,
    sourceTitle: safeHttpHost(entry.sourceUrl),
  }));

  const gridClass = isBento
    ? 'grid-cols-[1.45fr_1fr] max-w-[660px]'
    : isSingle
      ? 'grid-cols-1 max-w-[480px]'
      : 'grid-cols-2 max-w-[540px]';

  return (
    <div
      data-testid="chat-media-gallery"
      className={`my-3 grid ${gridClass} gap-1.5 rounded-2xl overflow-hidden`}
    >
      {visible.map((entry, idx) => {
        const isLastWithMore = idx === visible.length - 1 && extraCount > 0;
        const tileSpanClass = isBento && idx === 0
          ? 'row-span-2 h-[268px]'
          : isBento
            ? 'h-[131px]'
            : isSingle
              ? 'h-[240px]'
              : 'h-[172px]';
        const item = lightboxGallery[idx]!;
        return (
          <button
            key={`${entry.src}-${idx}`}
            type="button"
            data-testid="chat-inline-image"
            onClick={() =>
              onOpenImage({
                ...item,
                galleryItems: lightboxGallery,
              })
            }
            title={entry.alt || openPreviewLabel}
            aria-label={entry.alt || openPreviewLabel}
            className={`group/tile relative ${tileSpanClass} w-full overflow-hidden rounded-xl border border-zv-line-subtle/45 bg-zv-sunken/40 cursor-zoom-in`}
          >
            <img
              src={
                proxiedSrcs.has(entry.src) && /^https?:\/\//i.test(entry.src)
                  ? `/api/domain/surface/web/media-proxy?url=${encodeURIComponent(entry.src)}`
                  : entry.src
              }
              alt={entry.alt}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => handleTileError(entry.src)}
              className="size-full object-cover transition-transform duration-200 group-hover/tile:scale-[1.03] block"
            />
            {isLastWithMore && (
              <span
                data-testid="chat-media-gallery-more"
                className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-black/75 backdrop-blur-md border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-white shadow-zv-sm"
              >
                <Icon name="chrome.photo" size={12} />
                <span>{validEntries.length}</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

interface InlineRenderContext {
  readonly attachments?: readonly ChatAttachment[] | undefined;
  readonly linkDefinitions: ReadonlyMap<string, MarkdownDestination>;
  readonly renderedAttachmentIds: Set<string>;
  readonly renderedWidgetIds: Set<string>;
  readonly onOpenImage: (item: MediaLightboxItem) => void;
  readonly openPreviewLabel: string;
  readonly downloadFileLabel: string;
  readonly openInFilesLabel: string;
  readonly openExternalLabel: string;
  readonly onOpenInFiles?: ((filePath: string) => void) | undefined;
  readonly onOpenFileExternal?: ((filePath: string) => void) | undefined;
  readonly onOpenUrl?: ((url: string) => void) | undefined;
  readonly onOpenSources?: ((sources: readonly ParsedCitation[]) => void) | undefined;
  readonly onOpenExternalUrl?: ((url: string) => void) | undefined;
  readonly resolveFaviconUrl?: ((url: string) => Promise<string | null>) | undefined;
  readonly resolveLinkPreview?: ((url: string) => Promise<RichLinkPreviewMetadata | null>) | undefined;
  readonly renderWidget?:
    | ((specOrId: RichWidgetSpecPayload | string, key: string) => React.ReactNode)
    | undefined;
}

function findAttachmentByRef(
  attachments: readonly ChatAttachment[] | undefined,
  ref: string,
): ChatAttachment | undefined {
  if (!attachments || attachments.length === 0) return undefined;
  const normalized = ref.trim();
  if (!normalized) return undefined;
  const byId = attachments.find((att) => att.id === normalized);
  if (byId) return byId;
  const byName = attachments.find((att) => att.name === normalized);
  if (byName) return byName;
  const lower = normalized.toLowerCase();
  return attachments.find((att) => att.name.toLowerCase() === lower);
}

function isImageAttachment(att: ChatAttachment): boolean {
  return att.kind === 'image' || att.mimeType.toLowerCase().startsWith('image/');
}

function isVideoAttachment(att: ChatAttachment): boolean {
  return (
    att.kind === 'video' ||
    (!isImageAttachment(att) && att.mimeType.toLowerCase().startsWith('video/'))
  );
}

function isAudioAttachment(att: ChatAttachment): boolean {
  return (
    att.kind === 'audio' ||
    (!isImageAttachment(att) &&
      !isVideoAttachment(att) &&
      att.mimeType.toLowerCase().startsWith('audio/'))
  );
}

function renderAttachmentNode(
  att: ChatAttachment,
  key: string,
  ctx: InlineRenderContext,
  altOverride?: string,
): React.ReactNode {
  const src = resolveAttachmentSource(att);
  const renderFilePill = (nodeKey: string): React.ReactNode => (
    <InlineFilePill
      key={nodeKey}
      attachment={att}
      downloadFileLabel={ctx.downloadFileLabel}
      openInFilesLabel={ctx.openInFilesLabel}
      openExternalLabel={ctx.openExternalLabel}
      onOpenInFiles={ctx.onOpenInFiles}
      onOpenFileExternal={ctx.onOpenFileExternal}
    />
  );
  if (isImageAttachment(att)) {
    if (!src) return renderFilePill(key);
    return (
      <InlineImageWithActions
        key={key}
        src={src}
        alt={altOverride || att.name}
        name={att.name}
        mimeType={att.mimeType}
        filePath={att.filePath}
        openPreviewLabel={ctx.openPreviewLabel}
        onOpenImage={ctx.onOpenImage}
        onOpenInFiles={ctx.onOpenInFiles}
      />
    );
  }
  if (isVideoAttachment(att)) {
    if (!src) return renderFilePill(key);
    return (
      <video
        key={key}
        controls
        preload="metadata"
        src={src}
        data-testid="chat-inline-video"
        className="my-2 max-h-[380px] w-auto max-w-full rounded-xl border border-zv-line-subtle/60 bg-zv-sunken/40 object-contain"
      />
    );
  }
  if (isAudioAttachment(att)) {
    if (!src) return renderFilePill(key);
    return <InlineAudioPill key={key} src={src} name={att.name} />;
  }
  return renderFilePill(key);
}

function renderLinkNode(
  label: string,
  url: string,
  key: string,
  ctx: InlineRenderContext,
  title?: string,
): React.ReactNode {
  if (!isSafeLinkUrl(url)) {
    return <span key={key}>{label}</span>;
  }

  const isHttp = url.startsWith('http://') || url.startsWith('https://');
  if (isHttp) {
    return (
      <InlineLinkChip
        key={key}
        label={label}
        url={url}
        onOpenUrl={ctx.onOpenUrl}
        resolveFaviconUrl={ctx.resolveFaviconUrl}
        resolveLinkPreview={ctx.resolveLinkPreview}
      />
    );
  }

  const isZavorthDeepLink =
    url.toLowerCase().startsWith('zavorth://') || url.toLowerCase().startsWith('zavorth-dev://');
  if (isZavorthDeepLink && ctx.onOpenUrl) {
    return (
      <button
        key={key}
        type="button"
        onClick={() => ctx.onOpenUrl?.(url)}
        title={title ?? url}
        className="inline-flex items-center gap-1 rounded-md border border-zv-line-accent bg-zv-accent-soft px-1.5 py-0.5 text-[12px] font-medium text-zv-accent hover:opacity-90 transition-opacity cursor-pointer align-baseline"
        data-testid="inchat-deeplink-chip"
      >
        <span>{label}</span>
      </button>
    );
  }

  const parsedFile = parseLocalFileReference(url);
  if (parsedFile && ctx.onOpenInFiles) {
    return (
      <InlineFileLinkChip
        key={key}
        label={label}
        filePath={parsedFile.filePath}
        lineRange={parsedFile.lineRange}
        onOpenInFiles={ctx.onOpenInFiles}
      />
    );
  }

  return (
    <a
      key={key}
      href={url}
      title={title}
      className="text-zv-accent hover:underline underline-offset-2"
    >
      {label}
    </a>
  );
}

function renderInlineContent(
  text: string,
  baseKey: string,
  ctx: InlineRenderContext,
): React.ReactNode[] {
  const elements: React.ReactNode[] = [];
  let remaining = text;
  let keyIndex = 0;

  while (remaining.length > 0) {
    // 1. Inline code: `code`
    const codeMatch = remaining.match(/^`([^`\n]+)`/);
    if (codeMatch && codeMatch[1]) {
      elements.push(
        <code
          key={`${baseKey}-code-${keyIndex++}`}
          className="font-mono text-[11.5px] px-1.5 py-[1px] rounded-md bg-zv-raised/90 text-zv-accent"
        >
          <SecretText text={codeMatch[1]} />
        </code>,
      );
      remaining = remaining.slice(codeMatch[0].length);
      continue;
    }

    // 1a. LLM-controlled semantic highlight: ==text==, ==tone:text==, or <mark>text</mark>
    const markSyntaxMatch = remaining.match(/^==([^\n=](?:[^\n]*?[^\n=])?)==/);
    if (markSyntaxMatch && markSyntaxMatch[1]) {
      const { tone, text: innerText } = resolveSemanticHighlight(markSyntaxMatch[1]);
      elements.push(
        <mark
          key={`${baseKey}-mark-${keyIndex++}`}
          data-testid="chat-semantic-highlight"
          data-tone={tone}
          className={SEMANTIC_HIGHLIGHT_CLASSES[tone]}
        >
          {renderInlineContent(innerText, `${baseKey}-m-${keyIndex}`, ctx)}
        </mark>,
      );
      remaining = remaining.slice(markSyntaxMatch[0].length);
      continue;
    }

    const htmlMarkMatch = remaining.match(/^<mark(?:\s+data-tone="(accent|info|success|warning|warn|danger|violet)")?>([^\n<]+)<\/mark>/i);
    if (htmlMarkMatch && htmlMarkMatch[2]) {
      const toneInput = htmlMarkMatch[1] ? `${htmlMarkMatch[1]}:${htmlMarkMatch[2]}` : htmlMarkMatch[2];
      const { tone, text: innerText } = resolveSemanticHighlight(toneInput);
      elements.push(
        <mark
          key={`${baseKey}-hmark-${keyIndex++}`}
          data-testid="chat-semantic-highlight"
          data-tone={tone}
          className={SEMANTIC_HIGHLIGHT_CLASSES[tone]}
        >
          {renderInlineContent(innerText, `${baseKey}-hm-${keyIndex}`, ctx)}
        </mark>,
      );
      remaining = remaining.slice(htmlMarkMatch[0].length);
      continue;
    }

    // 1b. Inline attachment marker: [[attachment:<idOrName>]]
    const inlineAttachmentMatch = remaining.match(/^\[\[attachment:([^\]\n]+)\]\]/);
    if (inlineAttachmentMatch && inlineAttachmentMatch[1]) {
      const att = findAttachmentByRef(ctx.attachments, inlineAttachmentMatch[1]);
      if (att) {
        ctx.renderedAttachmentIds.add(att.id);
        elements.push(renderAttachmentNode(att, `${baseKey}-att-${keyIndex++}`, ctx));
        remaining = remaining.slice(inlineAttachmentMatch[0].length);
        continue;
      }
    }

    // 1c. Inline widget marker: [[widget:<id>]]
    const inlineWidgetMatch = remaining.match(/^\[\[widget:([^\]\n]+)\]\]/);
    if (inlineWidgetMatch && inlineWidgetMatch[1]) {
      const widgetId = inlineWidgetMatch[1].trim();
      if (widgetId && ctx.renderWidget) {
        ctx.renderedWidgetIds.add(widgetId);
        const wKey = `${baseKey}-widget-${keyIndex++}`;
        elements.push(
          <span key={wKey} className="inline-block my-1 align-top" data-testid="chat-inline-widget">
            {ctx.renderWidget(widgetId, wKey)}
          </span>,
        );
        remaining = remaining.slice(inlineWidgetMatch[0].length);
        continue;
      }
    }

    // 1d. Inline citation pill(s): ::citation{url="..." title="..."}
    const citationGroup = matchLeadingCitationGroup(remaining);
    if (citationGroup) {
      elements.push(
        <InlineCitationPillGroup
          key={`${baseKey}-cite-${keyIndex++}`}
          citations={citationGroup.citations}
          onOpenUrl={ctx.onOpenUrl}
          resolveFaviconUrl={ctx.resolveFaviconUrl}
          resolveLinkPreview={ctx.resolveLinkPreview}
        />,
      );
      remaining = remaining.slice(citationGroup.rawLength);
      continue;
    }

    // 2. Inline linked image: [![alt](imgUrl)](sourceUrl)
    const linkedImageMatch = matchLeadingLinkedMarkdownImage(remaining);
    if (linkedImageMatch) {
      const { alt, imageUrl, sourceUrl, rawLength } = linkedImageMatch;
      if (isSafeMediaUrl(imageUrl) && isSafeLinkUrl(sourceUrl)) {
        elements.push(
          <InlineImageWithActions
            key={`${baseKey}-limg-${keyIndex++}`}
            src={imageUrl}
            alt={alt}
            sourceUrl={sourceUrl}
            sourceTitle={safeHttpHost(sourceUrl)}
            filePath={inferLocalFilePath(imageUrl)}
            openPreviewLabel={ctx.openPreviewLabel}
            onOpenImage={ctx.onOpenImage}
            onOpenInFiles={ctx.onOpenInFiles}
            resolveFaviconUrl={ctx.resolveFaviconUrl}
          />,
        );
      }
      remaining = remaining.slice(rawLength);
      continue;
    }

    // 2b. Inline image / attachment-scheme image: ![alt](url)
    const imageMatch = matchLeadingMarkdownImage(remaining);
    if (imageMatch) {
      const { alt, url, title, rawLength } = imageMatch;
      const altText = alt || title || '';
      const trimmedUrl = url.trim();
      if (trimmedUrl.toLowerCase().startsWith('attachment:')) {
        const ref = trimmedUrl.slice('attachment:'.length).trim();
        const att = findAttachmentByRef(ctx.attachments, ref);
        if (att) {
          ctx.renderedAttachmentIds.add(att.id);
          elements.push(renderAttachmentNode(att, `${baseKey}-attimg-${keyIndex++}`, ctx, altText));
        }
        remaining = remaining.slice(rawLength);
        continue;
      }
      if (isSafeMediaUrl(url)) {
        const mediaKind = inferMediaKindFromUrl(url);
        if (mediaKind === 'video') {
          elements.push(
            <video
              key={`${baseKey}-vid-${keyIndex++}`}
              controls
              preload="metadata"
              src={url}
              data-testid="chat-inline-video"
              className="my-2 max-h-[380px] w-auto max-w-full rounded-xl border border-zv-line-subtle/60 bg-zv-sunken/40 object-contain"
            />,
          );
        } else if (mediaKind === 'audio') {
          elements.push(
            <InlineAudioPill
              key={`${baseKey}-aud-${keyIndex++}`}
              src={url}
              name={altText || undefined}
            />,
          );
        } else {
          elements.push(
            <InlineImageWithActions
              key={`${baseKey}-img-${keyIndex++}`}
              src={url}
              alt={altText}
              filePath={inferLocalFilePath(url)}
              openPreviewLabel={ctx.openPreviewLabel}
              onOpenImage={ctx.onOpenImage}
              onOpenInFiles={ctx.onOpenInFiles}
            />,
          );
        }
      }
      remaining = remaining.slice(rawLength);
      continue;
    }

    // 3. Reference link: [label][reference] or [reference]
    const referenceMatch =
      matchLeadingMarkdownReferenceLink(remaining) ??
      matchLeadingMarkdownShortcutReference(remaining);
    if (referenceMatch) {
      const definition = ctx.linkDefinitions.get(
        normalizeMarkdownReferenceLabel(referenceMatch.reference),
      );
      if (definition) {
        elements.push(
          renderLinkNode(
            referenceMatch.label,
            definition.url,
            `${baseKey}-reflink-${keyIndex++}`,
            ctx,
            definition.title,
          ),
        );
        remaining = remaining.slice(referenceMatch.rawLength);
        continue;
      }
    }

    // 4. Link: [label](url)
    const linkMatch = matchLeadingMarkdownLink(remaining);
    if (linkMatch) {
      const { label, url, title, rawLength } = linkMatch;
      elements.push(renderLinkNode(label, url, `${baseKey}-link-${keyIndex++}`, ctx, title));
      remaining = remaining.slice(rawLength);
      continue;
    }

    // 4. Bold: **text** or __text__
    const boldMatch = remaining.match(/^(\*\*|__)(.+?)\1/);
    if (boldMatch && boldMatch[2]) {
      elements.push(
        <strong key={`${baseKey}-bold-${keyIndex++}`} className="font-semibold text-zv-primary">
          {renderInlineContent(boldMatch[2], `${baseKey}-b-${keyIndex}`, ctx)}
        </strong>,
      );
      remaining = remaining.slice(boldMatch[0].length);
      continue;
    }

    // 5. Strikethrough: ~~text~~
    const strikeMatch = remaining.match(/^~~(.+?)~~/);
    if (strikeMatch && strikeMatch[1]) {
      elements.push(
        <del key={`${baseKey}-del-${keyIndex++}`} className="line-through text-zv-muted">
          {renderInlineContent(strikeMatch[1], `${baseKey}-s-${keyIndex}`, ctx)}
        </del>,
      );
      remaining = remaining.slice(strikeMatch[0].length);
      continue;
    }

    // 6. Italic: *text* or _text_
    const italicMatch = remaining.match(/^(\*|_)(.+?)\1/);
    if (italicMatch && italicMatch[2]) {
      elements.push(
        <em key={`${baseKey}-italic-${keyIndex++}`} className="italic text-zv-secondary">
          {renderInlineContent(italicMatch[2], `${baseKey}-i-${keyIndex}`, ctx)}
        </em>,
      );
      remaining = remaining.slice(italicMatch[0].length);
      continue;
    }

    // 7. Inline LaTeX math: \(...\), $$...$$, or $...$ (avoiding currency like $100)
    const parenMathMatch = remaining.match(/^\\\((.+?)\\\)/);
    if (parenMathMatch && parenMathMatch[1]?.trim()) {
      elements.push(
        <MathExpression
          key={`${baseKey}-imath-${keyIndex++}`}
          expression={parenMathMatch[1]}
          display={false}
        />,
      );
      remaining = remaining.slice(parenMathMatch[0].length);
      continue;
    }

    const doubleDollarMathMatch = remaining.match(/^\$\$([^$\n]+?)\$\$/);
    if (doubleDollarMathMatch && doubleDollarMathMatch[1]?.trim()) {
      elements.push(
        <MathExpression
          key={`${baseKey}-ddmath-${keyIndex++}`}
          expression={doubleDollarMathMatch[1].trim()}
          display={false}
        />,
      );
      remaining = remaining.slice(doubleDollarMathMatch[0].length);
      continue;
    }

    const dollarMathMatch = remaining.match(/^\$(?!\s)([^$\n]+?)(?<!\s)\$(?![0-9])/);
    if (dollarMathMatch && dollarMathMatch[1]) {
      const candidate = dollarMathMatch[1];
      const looksLikeCurrency = /^\d[\d.,]*$/.test(candidate.trim());
      if (!looksLikeCurrency) {
        elements.push(
          <MathExpression
            key={`${baseKey}-dmath-${keyIndex++}`}
            expression={candidate}
            display={false}
          />,
        );
        remaining = remaining.slice(dollarMathMatch[0].length);
        continue;
      }
    }

    const nextSpecialIndex = remaining.search(/[`![*_~$]|==|<mark[\s>]|::citation\{|\\\(/i);
    if (nextSpecialIndex === -1) {
      elements.push(
        <span key={`${baseKey}-txt-${keyIndex++}`}>
          <SecretText text={remaining} />
        </span>,
      );
      break;
    } else if (nextSpecialIndex > 0) {
      elements.push(
        <span key={`${baseKey}-txt-${keyIndex++}`}>
          <SecretText text={remaining.slice(0, nextSpecialIndex)} />
        </span>,
      );
      remaining = remaining.slice(nextSpecialIndex);
    } else {
      elements.push(<span key={`${baseKey}-txt-${keyIndex++}`}>{remaining[0]}</span>);
      remaining = remaining.slice(1);
    }
  }

  return elements;
}

const RICH_MESSAGE_BODY_COMPARE_KEYS: readonly (keyof RichMessageBodyProps)[] = [
  'content', 'attachments', 'widgetIds', 'isStreaming', 'className',
  'onOpenLightbox', 'onOpenInFiles', 'onOpenFileExternal', 'onOpenUrl',
  'onOpenSources', 'onOpenExternalUrl', 'resolveFaviconUrl',
  'resolveLinkPreview', 'renderCodeContent', 'renderWidget',
  'onChatFirstAction', 'onSelectAskOption', 'onSelectFollowUp', 'onEmbedOutcome',
  'onVisualizeTable', 'onOpenCodeInStudio', 'onOpenCodeInBrowser',
];

/**
 * Value equality for memoization: strings compare directly, id lists and
 * attachment lists compare element-wise (callers may rebuild the arrays on
 * every store tick while the message itself is unchanged), callbacks compare
 * by reference (callers stabilize them with useCallback).
 */
function richMessageBodyPropsEqual(previous: RichMessageBodyProps, next: RichMessageBodyProps): boolean {
  for (const key of RICH_MESSAGE_BODY_COMPARE_KEYS) {
    const before = previous[key];
    const after = next[key];
    if (before === after) continue;
    if (key === 'widgetIds') {
      const a = [...((before as readonly string[] | undefined) ?? [])];
      const b = [...((after as readonly string[] | undefined) ?? [])];
      if (a.length === b.length && a.every((value, index) => value === b[index])) continue;
      return false;
    }
    if (key === 'attachments') {
      const a = [...((before as readonly ChatAttachment[] | undefined) ?? [])];
      const b = [...((after as readonly ChatAttachment[] | undefined) ?? [])];
      if (a.length === b.length && a.every((value, index) => value === b[index])) continue;
      return false;
    }
    return false;
  }
  return true;
}

const RichMessageBodyInner: React.FC<RichMessageBodyProps> = ({
  content,
  attachments,
  widgetIds,
  isStreaming = false,
  className = '',
  onOpenLightbox,
  onOpenInFiles,
  onOpenFileExternal,
  onOpenUrl,
  onOpenSources,
  onOpenExternalUrl,
  resolveFaviconUrl,
  resolveLinkPreview,
  renderCodeContent,
  renderWidget,
  onChatFirstAction,
  onSelectAskOption,
  onSelectFollowUp,
  onEmbedOutcome,
  onVisualizeTable,
  onOpenCodeInStudio,
  onOpenCodeInBrowser,
}) => {
  const t = useTranslator();
  const uniquePrefix = useId();
  const [internalLightboxItem, setInternalLightboxItem] = useState<MediaLightboxItem | null>(null);

  const handleOpenImage = useCallback(
    (item: MediaLightboxItem) => {
      if (onOpenLightbox) {
        onOpenLightbox(item);
      } else {
        setInternalLightboxItem(item);
      }
    },
    [onOpenLightbox],
  );

  const openPreviewLabel = t('chat.media.openPreview');
  const downloadFileLabel = t('chat.media.downloadFile');
  const openInFilesLabel = t('chat.media.openInFiles');
  const openExternalLabel = t('action.open');

  const hasContent = Boolean(content && content.length > 0);
  const hasAttachments = Boolean(attachments && attachments.length > 0);
  const hasWidgets = Boolean(widgetIds && widgetIds.length > 0);

  if (!hasContent && !hasAttachments && !hasWidgets) {
    return null;
  }

  const normalizedContent = hasContent
    ? stripRedundantSourcesFooter(normalizeCitationPunctuation(content.replace(/\r\n/g, '\n')))
    : '';
  const contentLines = hasContent ? normalizedContent.split('\n') : [];
  const linkDefinitions = collectMarkdownLinkDefinitions(contentLines);

  const renderedAttachmentIds = new Set<string>();
  const renderedWidgetIds = new Set<string>();
  const inlineCtx: InlineRenderContext = {
    attachments,
    linkDefinitions,
    renderedAttachmentIds,
    renderedWidgetIds,
    onOpenImage: handleOpenImage,
    openPreviewLabel,
    downloadFileLabel,
    openInFilesLabel,
    openExternalLabel,
    onOpenInFiles,
    onOpenFileExternal,
    onOpenUrl,
    onOpenExternalUrl,
    resolveFaviconUrl,
    resolveLinkPreview,
    renderWidget,
  };
  const blocks: React.ReactNode[] = [];

  if (hasContent) {
    const lines = contentLines;
    let i = 0;
    let blockKey = 0;

    while (i < lines.length) {
      const line = lines[i] ?? '';
      const trimmedMathLine = line.trim();
      if (trimmedMathLine.startsWith('$$') || trimmedMathLine.startsWith('\\[')) {
        const isBracket = trimmedMathLine.startsWith('\\[');
        const closeMarker = isBracket ? '\\]' : '$$';
        if (trimmedMathLine.length > 4 && trimmedMathLine.endsWith(closeMarker)) {
          blocks.push(
            <MathExpression
              key={`math-${blockKey++}`}
              expression={trimmedMathLine.slice(2, -2)}
              display
            />,
          );
          i += 1;
          continue;
        }
        const mathLines: string[] = [];
        const firstInner = trimmedMathLine.slice(2).trim();
        if (firstInner) mathLines.push(firstInner);
        i += 1;
        while (i < lines.length && !(lines[i] ?? '').trim().includes(closeMarker)) {
          mathLines.push(lines[i] ?? '');
          i += 1;
        }
        if (i < lines.length) {
          const closingLine = (lines[i] ?? '').trim();
          const closeIdx = closingLine.indexOf(closeMarker);
          const beforeClose = closeIdx > 0 ? closingLine.slice(0, closeIdx).trim() : '';
          if (beforeClose) mathLines.push(beforeClose);
          i += 1;
        }
        blocks.push(
          <MathExpression key={`math-${blockKey++}`} expression={mathLines.join('\n')} display />,
        );
        continue;
      }

      const beginEnvMatch = trimmedMathLine.match(/^\\begin\{(aligned|align\*?|equation\*?|gather\*?|cases|bmatrix|pmatrix|vmatrix)\}/);
      if (beginEnvMatch && beginEnvMatch[1]) {
        const envName = beginEnvMatch[1];
        const endTag = `\\end{${envName}}`;
        const envLines: string[] = [trimmedMathLine];
        i += 1;
        if (!trimmedMathLine.includes(endTag)) {
          while (i < lines.length) {
            const cur = lines[i] ?? '';
            envLines.push(cur);
            i += 1;
            if (cur.includes(endTag)) break;
          }
        }
        blocks.push(
          <MathExpression key={`math-${blockKey++}`} expression={envLines.join('\n')} display />,
        );
        continue;
      }

      if (isMarkdownLinkDefinitionLine(line)) {
        i += 1;
        continue;
      }

      // 1. Fenced code block or inline PrismUI fence: ```[language]
      if (line.trim().startsWith('```')) {
        const language = line.trim().slice(3).trim();
        const codeLines: string[] = [];
        i += 1;
        while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
          codeLines.push(lines[i] ?? '');
          i += 1;
        }
        const hasClosingFence = i < lines.length && (lines[i] ?? '').trim().startsWith('```');
        i += 1;
        const rawCode = codeLines.join('\n');

        if (isStreaming && !hasClosingFence && isPrismFenceLanguage(language)) {
          const partialSpec = tryParsePartialPrismFence(language, rawCode);
          if (partialSpec && renderWidget) {
            const wKey = `${uniquePrefix}-prism-streaming-${blockKey++}`;
            blocks.push(
              <div key={wKey} className="my-2" data-testid="chat-inline-prism-fence">
                {renderWidget(partialSpec, wKey)}
              </div>,
            );
            continue;
          }
          blocks.push(
            <div
              key={`${uniquePrefix}-prism-skeleton-${blockKey++}`}
              data-testid="prism-streaming-skeleton"
              className="my-2 min-h-[84px] w-full rounded-3xl border border-zv-line-subtle/50 bg-zv-raised/35 animate-pulse"
            />,
          );
          continue;
        }

        if (hasClosingFence) {
          const prismSpec = tryParsePrismFence(language, rawCode);
          if (prismSpec && renderWidget) {
            if (prismSpec.id) {
              renderedWidgetIds.add(prismSpec.id);
            }
            const wKey = `${uniquePrefix}-prism-fence-${blockKey++}`;
            blocks.push(
              <div key={wKey} className="my-2" data-testid="chat-inline-prism-fence">
                {renderWidget(prismSpec, wKey)}
              </div>,
            );
            continue;
          }
        }

        const normalizedFenceLang = language.trim().toLowerCase();
        if (
          hasClosingFence
          && (normalizedFenceLang === 'latex' || normalizedFenceLang === 'tex' || normalizedFenceLang === 'math')
          && rawCode.trim().length > 0
          && !/\\documentclass\b/i.test(rawCode)
        ) {
          blocks.push(
            <MathExpression
              key={`${uniquePrefix}-fenced-math-${blockKey++}`}
              expression={rawCode.trim()}
              display
            />,
          );
          continue;
        }
        if (normalizedFenceLang === 'mermaid' || normalizedFenceLang === 'svg') {
          blocks.push(
            <RichDiagramEmbed
              key={`${uniquePrefix}-embed-${blockKey++}`}
              kind={normalizedFenceLang}
              code={rawCode}
            />,
          );
          continue;
        }

        if (normalizedFenceLang === 'zv-audio') {
          const audioSpec = parseAudioEmbedPayload(rawCode);
          if (audioSpec) {
            blocks.push(
              <AudioWaveformEmbed
                key={`${uniquePrefix}-audio-embed-${blockKey++}`}
                spec={audioSpec}
              />,
            );
            continue;
          }
        }

        if (normalizedFenceLang === 'zv-table') {
          const tableSpec = parseTableEmbedPayload(rawCode);
          if (tableSpec) {
            blocks.push(
              <InteractiveTableEmbed
                key={`${uniquePrefix}-table-embed-${blockKey++}`}
                title={tableSpec.title}
                headers={tableSpec.headers}
                rows={tableSpec.rows}
                onVisualizeAsChart={onVisualizeTable ? (prompt) => void onVisualizeTable(prompt) : undefined}
              />,
            );
            continue;
          }
        }

        if (normalizedFenceLang === 'zv-action') {
          const actionSpec = parseChatFirstActionPayload(rawCode);
          if (actionSpec) {
            blocks.push(
              <ChatFirstActionCard
                key={`${uniquePrefix}-action-embed-${blockKey++}`}
                spec={actionSpec}
                onConfirm={onChatFirstAction}
              />,
            );
            continue;
          }
        }

        if (normalizedFenceLang === 'zv-ask') {
          const askSpec = parseAskDirectivePayload(rawCode);
          if (askSpec) {
            blocks.push(
              <AskDirectiveCard
                key={`${uniquePrefix}-ask-embed-${blockKey++}`}
                spec={askSpec}
                onSelectOption={onSelectAskOption}
              />,
            );
            continue;
          }
        }

        if (normalizedFenceLang === 'zv-http' || normalizedFenceLang === 'zv-json-inspector') {
          const httpSpec = parseHttpInspectorPayload(rawCode);
          if (httpSpec) {
            blocks.push(
              <JsonHttpInspectorEmbed
                key={`${uniquePrefix}-http-embed-${blockKey++}`}
                spec={httpSpec}
              />,
            );
            continue;
          }
        }

        if (normalizedFenceLang === 'diff' || normalizedFenceLang === 'zv-diff') {
          const diffDocument = parseUnifiedDiff(rawCode);
          if (diffDocument && diffDocument.hunks.length > 0) {
            blocks.push(
              <DiffHunkEmbed
                key={`${uniquePrefix}-diff-embed-${blockKey++}`}
                document={diffDocument}
              />,
            );
            continue;
          }
        }

        if (normalizedFenceLang === 'zv-timeline') {
          const timelineSpec = parseTimelineEmbedPayload(rawCode);
          if (timelineSpec) {
            blocks.push(
              <TimelineEmbed
                key={`${uniquePrefix}-timeline-embed-${blockKey++}`}
                spec={timelineSpec}
              />,
            );
            continue;
          }
        }

        if (normalizedFenceLang === 'zv-sheet') {
          const sheetSpec = parseSheetEmbedPayload(rawCode);
          if (sheetSpec) {
            blocks.push(
              <SheetEmbed
                key={`${uniquePrefix}-sheet-embed-${blockKey++}`}
                spec={sheetSpec}
                onSendValues={onSelectFollowUp ? (prompt) => onSelectFollowUp(prompt) : undefined}
                onOutcome={onEmbedOutcome}
              />,
            );
            continue;
          }
        }

        if (normalizedFenceLang === 'zv-map') {
          const mapSpec = parseMapEmbedPayload(rawCode);
          if (mapSpec) {
            blocks.push(
              <MapEmbed
                key={`${uniquePrefix}-map-embed-${blockKey++}`}
                spec={mapSpec}
                onOpenUrl={onOpenUrl}
                onOutcome={onEmbedOutcome}
              />,
            );
            continue;
          }
        }

        if (normalizedFenceLang === 'zv-followups' || normalizedFenceLang === 'zv-followup') {
          const followUpSpec = parseFollowUpSuggestionsPayload(rawCode);
          if (followUpSpec) {
            blocks.push(
              <FollowUpChipsEmbed
                key={`${uniquePrefix}-followup-embed-${blockKey++}`}
                spec={followUpSpec}
                onSelectFollowUp={onSelectFollowUp}
              />,
            );
            continue;
          }
          if (isStreaming) {
            continue;
          }
        }

        blocks.push(
          <RichCodeBlock
            key={`${uniquePrefix}-block-${blockKey++}`}
            language={language}
            code={rawCode}
            renderCodeContent={renderCodeContent}
            onOpenCodeInStudio={onOpenCodeInStudio}
            onOpenCodeInBrowser={onOpenCodeInBrowser}
          />,
        );
        continue;
      }

      // 1b. Standalone attachment marker: [[attachment:<idOrName>]]
      const standaloneAttMatch = line.trim().match(/^\[\[attachment:([^\]\n]+)\]\]$/);
      if (standaloneAttMatch && standaloneAttMatch[1]) {
        const att = findAttachmentByRef(attachments, standaloneAttMatch[1]);
        if (att) {
          renderedAttachmentIds.add(att.id);
          blocks.push(
            <div key={`${uniquePrefix}-block-${blockKey++}`} className="my-1.5">
              {renderAttachmentNode(att, `${uniquePrefix}-att-${blockKey}`, inlineCtx)}
            </div>,
          );
          i += 1;
          continue;
        }
      }

      // 1c. Standalone widget marker: [[widget:<id>]]
      const standaloneWidgetMatch = line.trim().match(/^\[\[widget:([^\]\n]+)\]\]$/);
      if (standaloneWidgetMatch && standaloneWidgetMatch[1] && renderWidget) {
        const widgetId = standaloneWidgetMatch[1].trim();
        if (widgetId) {
          renderedWidgetIds.add(widgetId);
          const wKey = `${uniquePrefix}-widget-${blockKey++}`;
          blocks.push(
            <div key={wKey} className="my-2" data-testid="chat-inline-widget">
              {renderWidget(widgetId, wKey)}
            </div>,
          );
          i += 1;
          continue;
        }
      }

      // 1d. Standalone YouTube or Map URL embed card (opt-in privacy-preserving)
      const standaloneUrlLine = line.trim();
      if (
        /^https?:\/\/\S+$/i.test(standaloneUrlLine) &&
        isSafeLinkUrl(standaloneUrlLine) &&
        resolveRichEmbedTarget(standaloneUrlLine) !== null
      ) {
        blocks.push(
          <RichUrlEmbedCard
            key={`${uniquePrefix}-url-embed-${blockKey++}`}
            url={standaloneUrlLine}
            onOpenExternal={onOpenExternalUrl ?? onOpenUrl}
          />,
        );
        i += 1;
        continue;
      }

      // 2. Standalone image / gallery group: [![alt](imageUrl)](sourceUrl) or ![alt](imageUrl)
      const parseStandaloneImageLine = (rawLine: string): CompactGalleryEntry | null => {
        const linked = matchStandaloneLinkedMarkdownImage(rawLine);
        if (linked && isSafeMediaUrl(linked.imageUrl) && isSafeLinkUrl(linked.sourceUrl)) {
          return { src: linked.imageUrl, alt: linked.alt, sourceUrl: linked.sourceUrl };
        }
        const plain = matchStandaloneMarkdownImage(rawLine);
        if (plain && !plain.url.trim().toLowerCase().startsWith('attachment:') && isSafeMediaUrl(plain.url)) {
          const mediaKind = inferMediaKindFromUrl(plain.url);
          if (mediaKind !== 'video' && mediaKind !== 'audio') {
            return { src: plain.url, alt: plain.alt || plain.title || '' };
          }
        }
        return null;
      };

      const firstGalleryEntry = parseStandaloneImageLine(line);
      if (firstGalleryEntry) {
        const galleryEntries: CompactGalleryEntry[] = [firstGalleryEntry];
        let cursor = i + 1;
        while (cursor < lines.length) {
          const candidateLine = lines[cursor] ?? '';
          if (candidateLine.trim() === '') {
            const nextNonBlank = lines[cursor + 1] ?? '';
            const nextEntry = parseStandaloneImageLine(nextNonBlank);
            if (nextEntry) {
              galleryEntries.push(nextEntry);
              cursor += 2;
              continue;
            }
            break;
          }
          const directEntry = parseStandaloneImageLine(candidateLine);
          if (!directEntry) break;
          galleryEntries.push(directEntry);
          cursor += 1;
        }

        if (galleryEntries.length >= 2) {
          blocks.push(
            <CompactWebMediaGallery
              key={`${uniquePrefix}-gallery-${blockKey++}`}
              entries={galleryEntries}
              openPreviewLabel={openPreviewLabel}
              onOpenImage={handleOpenImage}
            />,
          );
        } else {
          blocks.push(
            <div key={`${uniquePrefix}-block-${blockKey++}`} className="my-2">
              <InlineImageWithActions
                src={firstGalleryEntry.src}
                alt={firstGalleryEntry.alt}
                sourceUrl={firstGalleryEntry.sourceUrl}
                sourceTitle={safeHttpHost(firstGalleryEntry.sourceUrl)}
                filePath={inferLocalFilePath(firstGalleryEntry.src)}
                openPreviewLabel={openPreviewLabel}
                onOpenImage={handleOpenImage}
                onOpenInFiles={onOpenInFiles}
                resolveFaviconUrl={resolveFaviconUrl}
              />
            </div>,
          );
        }
        i = cursor;
        continue;
      }

      // 2b. Standalone attachment / audio / video line: ![alt](url) or ![alt](attachment:<idOrName>)
      const standaloneImageMatch = matchStandaloneMarkdownImage(line);
      if (standaloneImageMatch) {
        const { alt, url } = standaloneImageMatch;
        const trimmedUrl = url.trim();
        if (trimmedUrl.toLowerCase().startsWith('attachment:')) {
          const ref = trimmedUrl.slice('attachment:'.length).trim();
          const att = findAttachmentByRef(attachments, ref);
          if (att) {
            renderedAttachmentIds.add(att.id);
            blocks.push(
              <div key={`${uniquePrefix}-block-${blockKey++}`} className="my-2">
                {renderAttachmentNode(att, `${uniquePrefix}-attimg-${blockKey}`, inlineCtx, alt)}
              </div>,
            );
          }
          i += 1;
          continue;
        }
        if (isSafeMediaUrl(url)) {
          const mediaKind = inferMediaKindFromUrl(url);
          if (mediaKind === 'video') {
            blocks.push(
              <div key={`${uniquePrefix}-block-${blockKey++}`} className="my-2">
                <video
                  controls
                  preload="metadata"
                  src={url}
                  data-testid="chat-inline-video"
                  className="max-h-[380px] w-auto max-w-full rounded-xl border border-zv-line-subtle/60 bg-zv-sunken/40 object-contain"
                />
              </div>,
            );
          } else if (mediaKind === 'audio') {
            blocks.push(
              <div key={`${uniquePrefix}-block-${blockKey++}`} className="my-1.5">
                <InlineAudioPill src={url} name={alt || undefined} />
              </div>,
            );
          }
          i += 1;
          continue;
        }
      }

      // 3. Headings: #, ##, ###, ####, #####, ######
      const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
      if (headingMatch && headingMatch[1] && headingMatch[2] !== undefined) {
        const level = headingMatch[1].length;
        const text = headingMatch[2];
        const inline = renderInlineContent(text, `${uniquePrefix}-h-${blockKey}`, inlineCtx);

        switch (level) {
          case 1:
            blocks.push(
              <h1
                key={`${uniquePrefix}-block-${blockKey++}`}
                className="text-[17px] font-semibold text-zv-primary mt-3.5 mb-1.5 leading-snug tracking-tight"
              >
                {inline}
              </h1>,
            );
            break;
          case 2:
            blocks.push(
              <h2
                key={`${uniquePrefix}-block-${blockKey++}`}
                className="text-[15px] font-semibold text-zv-primary mt-3 mb-1.5 leading-snug tracking-tight"
              >
                {inline}
              </h2>,
            );
            break;
          case 3:
            blocks.push(
              <h3
                key={`${uniquePrefix}-block-${blockKey++}`}
                className="text-[13.5px] font-medium text-zv-primary mt-2.5 mb-1 leading-snug"
              >
                {inline}
              </h3>,
            );
            break;
          default:
            blocks.push(
              <h4
                key={`${uniquePrefix}-block-${blockKey++}`}
                className="text-[12.5px] font-medium text-zv-primary mt-2 mb-1"
              >
                {inline}
              </h4>,
            );
            break;
        }
        i += 1;
        continue;
      }

      // 4. Horizontal Rule
      if (/^(?:---|\*\*\*|___)\s*$/.test(line.trim())) {
        blocks.push(
          <hr
            key={`${uniquePrefix}-block-${blockKey++}`}
            className="my-3 border-t border-zv-line"
          />,
        );
        i += 1;
        continue;
      }

      // 5. Blockquotes: > quote
      if (line.trim().startsWith('>')) {
        const quoteLines: string[] = [];
        while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
          quoteLines.push((lines[i] ?? '').replace(/^>\s?/, ''));
          i += 1;
        }
        blocks.push(
          <blockquote
            key={`${uniquePrefix}-block-${blockKey++}`}
            className="border-l-2 border-zv-line-strong pl-3.5 my-2 text-zv-muted italic text-[12.5px] leading-relaxed"
          >
            {quoteLines.map((qLine, qIdx) => (
              <div key={qIdx}>
                {renderInlineContent(qLine, `${uniquePrefix}-q-${qIdx}`, inlineCtx)}
              </div>
            ))}
          </blockquote>,
        );
        continue;
      }

      // 6. Tables: GFM pipe tables upgraded to InteractiveTableEmbed.
      const table = parseMarkdownTable(lines, i);
      if (table) {
        const tableBlockIdx = blockKey++;
        blocks.push(
          <InteractiveTableEmbed
            key={`${uniquePrefix}-block-${tableBlockIdx}`}
            headers={table.header}
            rows={table.rows}
            alignments={table.alignments}
            onVisualizeAsChart={onVisualizeTable ? (prompt) => void onVisualizeTable(prompt) : undefined}
            renderHeader={(headerCell, hIdx) =>
              renderInlineContent(
                headerCell,
                `${uniquePrefix}-th-${tableBlockIdx}-${hIdx}`,
                inlineCtx,
              )
            }
            renderCell={(cell, rIdx, cIdx) =>
              renderInlineContent(
                cell,
                `${uniquePrefix}-td-${tableBlockIdx}-${rIdx}-${cIdx}`,
                inlineCtx,
              )
            }
          />,
        );
        i = table.endIndex;
        continue;
      }

      // 7. Lists: unordered (- or * or +) and ordered (\d+.)
      const isUnordered = /^(\s*)(?:[-*+])\s+(.*)$/.test(line);
      const isOrdered = /^(\s*)\d+\.\s+(.*)$/.test(line);

      if (isUnordered || isOrdered) {
        const isListOrdered = isOrdered;
        const listItems: Array<{ indent: number; text: string }> = [];

        while (i < lines.length) {
          const currentLine = lines[i] ?? '';
          const uMatch = currentLine.match(/^(\s*)(?:[-*+])\s+(.*)$/);
          const oMatch = currentLine.match(/^(\s*)\d+\.\s+(.*)$/);
          if (isListOrdered && oMatch && oMatch[1] !== undefined && oMatch[2] !== undefined) {
            listItems.push({ indent: oMatch[1].length, text: oMatch[2] });
            i += 1;
          } else if (!isListOrdered && uMatch && uMatch[1] !== undefined && uMatch[2] !== undefined) {
            listItems.push({ indent: uMatch[1].length, text: uMatch[2] });
            i += 1;
          } else {
            break;
          }
        }

        const renderListItemNode = (text: string, itemKey: string) => {
          const leadingLinked = matchLeadingLinkedMarkdownImage(text.trimStart());
          if (
            leadingLinked &&
            isSafeMediaUrl(leadingLinked.imageUrl) &&
            isSafeLinkUrl(leadingLinked.sourceUrl)
          ) {
            const rest = text.trimStart().slice(leadingLinked.rawLength).trimStart();
            return (
              <div className="flex items-start gap-3 my-1">
                <button
                  type="button"
                  data-testid="chat-media-row-thumb"
                  onClick={() =>
                    handleOpenImage({
                      src: leadingLinked.imageUrl,
                      alt: leadingLinked.alt,
                      sourceUrl: leadingLinked.sourceUrl,
                      sourceTitle: safeHttpHost(leadingLinked.sourceUrl),
                    })
                  }
                  title={leadingLinked.alt || openPreviewLabel}
                  aria-label={leadingLinked.alt || openPreviewLabel}
                  className="size-[68px] shrink-0 overflow-hidden rounded-xl border border-zv-line-subtle/60 bg-zv-sunken/40 cursor-zoom-in"
                >
                  <img
                    src={leadingLinked.imageUrl}
                    alt={leadingLinked.alt}
                    loading="lazy"
                    className="size-full object-cover block"
                  />
                </button>
                <div className="min-w-0 flex-1">
                  {renderInlineContent(rest, itemKey, inlineCtx)}
                </div>
              </div>
            );
          }

          const leadingPlain = matchLeadingMarkdownImage(text.trimStart());
          if (
            leadingPlain &&
            !leadingPlain.url.trim().toLowerCase().startsWith('attachment:') &&
            isSafeMediaUrl(leadingPlain.url) &&
            inferMediaKindFromUrl(leadingPlain.url) === 'image'
          ) {
            const rest = text.trimStart().slice(leadingPlain.rawLength).trimStart();
            return (
              <div className="flex items-start gap-3 my-1">
                <button
                  type="button"
                  data-testid="chat-media-row-thumb"
                  onClick={() =>
                    handleOpenImage({
                      src: leadingPlain.url,
                      alt: leadingPlain.alt,
                    })
                  }
                  title={leadingPlain.alt || openPreviewLabel}
                  aria-label={leadingPlain.alt || openPreviewLabel}
                  className="size-[68px] shrink-0 overflow-hidden rounded-xl border border-zv-line-subtle/60 bg-zv-sunken/40 cursor-zoom-in"
                >
                  <img
                    src={leadingPlain.url}
                    alt={leadingPlain.alt}
                    loading="lazy"
                    className="size-full object-cover block"
                  />
                </button>
                <div className="min-w-0 flex-1">
                  {renderInlineContent(rest, itemKey, inlineCtx)}
                </div>
              </div>
            );
          }

          return renderInlineContent(text, itemKey, inlineCtx);
        };

        const hasMediaRows = listItems.some((item) => {
          const trimmed = item.text.trimStart();
          return Boolean(
            matchLeadingLinkedMarkdownImage(trimmed) || matchLeadingMarkdownImage(trimmed),
          );
        });

        if (isListOrdered) {
          blocks.push(
            <ol
              key={`${uniquePrefix}-block-${blockKey++}`}
              className={`${hasMediaRows ? 'list-none pl-0 gap-2.5' : 'list-decimal pl-5 gap-1'} my-2 flex flex-col text-[13px] leading-relaxed text-zv-primary`}
            >
              {listItems.map((item, itemIdx) => (
                <li key={itemIdx}>
                  {renderListItemNode(item.text, `${uniquePrefix}-oli-${itemIdx}`)}
                </li>
              ))}
            </ol>,
          );
        } else {
          blocks.push(
            <ul
              key={`${uniquePrefix}-block-${blockKey++}`}
              className={`${hasMediaRows ? 'list-none pl-0 gap-2.5' : 'list-disc pl-5 gap-1'} my-2 flex flex-col text-[13px] leading-relaxed text-zv-primary`}
            >
              {listItems.map((item, itemIdx) => (
                <li key={itemIdx}>
                  {renderListItemNode(item.text, `${uniquePrefix}-uli-${itemIdx}`)}
                </li>
              ))}
            </ul>,
          );
        }
        continue;
      }

      // 8. Empty lines: skip
      if (!line.trim()) {
        i += 1;
        continue;
      }

      // 9. Paragraph: collect consecutive non-empty lines
      const paragraphLines: string[] = [];
      while (
        i < lines.length &&
        (lines[i] ?? '').trim() &&
        !(lines[i] ?? '').trim().startsWith('```') &&
        !/^\[\[(?:attachment|widget):[^\]\n]+\]\]$/.test((lines[i] ?? '').trim()) &&
        !matchStandaloneMarkdownImage(lines[i] ?? '') &&
        !(lines[i] ?? '').match(/^#{1,6}\s+/) &&
        !(lines[i] ?? '').trim().startsWith('>') &&
        !/^(?:---|\*\*\*|___)\s*$/.test((lines[i] ?? '').trim()) &&
        !/^(\s*)(?:[-*+]|\d+\.)\s+/.test(lines[i] ?? '') &&
        !(lines[i] ?? '').trim().startsWith('|')
      ) {
        paragraphLines.push(lines[i] ?? '');
        i += 1;
      }

      // A line that starts with a pipe but is not a valid table must still be
      // consumed; otherwise the outer loop would revisit it forever.
      if (paragraphLines.length === 0) {
        paragraphLines.push(line);
        i += 1;
      }

      blocks.push(
        <p
          key={`${uniquePrefix}-block-${blockKey++}`}
          className="leading-[22px] text-zv-primary my-1.5 font-normal text-[13px] break-words"
        >
          {paragraphLines.map((pLine, pIdx) => (
            <React.Fragment key={pIdx}>
              {pIdx > 0 && <br />}
              {renderInlineContent(pLine, `${uniquePrefix}-p-${blockKey}-${pIdx}`, inlineCtx)}
            </React.Fragment>
          ))}
        </p>,
      );
    }
  }

  const remainingAttachments = (attachments ?? []).filter(
    (att) => !renderedAttachmentIds.has(att.id),
  );
  const imageAttachments = remainingAttachments.filter(isImageAttachment);
  const videoAttachments = remainingAttachments.filter(isVideoAttachment);
  const audioAttachments = remainingAttachments.filter(isAudioAttachment);
  const fileAttachments = remainingAttachments.filter(
    (att) => !isImageAttachment(att) && !isVideoAttachment(att) && !isAudioAttachment(att),
  );

  const hasFooterAttachments =
    imageAttachments.length > 0 ||
    videoAttachments.length > 0 ||
    audioAttachments.length > 0 ||
    fileAttachments.length > 0;

  const remainingWidgetIds = (widgetIds ?? []).filter((id) => !renderedWidgetIds.has(id));

  return (
    <div className={`markdown-body select-text flex flex-col gap-1.5 ${className}`}>
      {blocks.length > 0 && <div>{blocks}</div>}

      {hasContent && (
        <SourcesClusterDrawer
          content={normalizedContent}
          onOpenUrl={onOpenUrl}
          onOpenSources={onOpenSources}
          resolveFaviconUrl={resolveFaviconUrl}
        />
      )}

      {hasFooterAttachments && (
        <div className="mt-1 flex flex-col gap-1.5" data-testid="chat-attachments-footer">
          {/* Footer Image Attachments */}
          {imageAttachments.length > 0 && (
            <div
              className="flex flex-wrap items-start gap-2.5"
              data-testid="chat-image-attachments"
            >
              {imageAttachments.map((att) => {
                const src = resolveAttachmentSource(att);
                if (!src) {
                  return (
                    <InlineFilePill
                      key={att.id}
                      attachment={att}
                      downloadFileLabel={downloadFileLabel}
                      openInFilesLabel={openInFilesLabel}
                      openExternalLabel={openExternalLabel}
                      onOpenInFiles={onOpenInFiles}
                      onOpenFileExternal={onOpenFileExternal}
                    />
                  );
                }
                return (
                  <InlineImageWithActions
                    key={att.id}
                    src={src}
                    alt={att.name}
                    name={att.name}
                    mimeType={att.mimeType}
                    filePath={att.filePath}
                    openPreviewLabel={openPreviewLabel}
                    onOpenImage={handleOpenImage}
                    onOpenInFiles={onOpenInFiles}
                  />
                );
              })}
            </div>
          )}

          {/* Footer Video Attachments */}
          {videoAttachments.length > 0 && (
            <div className="flex flex-col gap-2" data-testid="chat-video-attachments">
              {videoAttachments.map((att) => {
                const src = resolveAttachmentSource(att);
                if (!src) {
                  return (
                    <InlineFilePill
                      key={att.id}
                      attachment={att}
                      downloadFileLabel={downloadFileLabel}
                      openInFilesLabel={openInFilesLabel}
                      openExternalLabel={openExternalLabel}
                      onOpenInFiles={onOpenInFiles}
                      onOpenFileExternal={onOpenFileExternal}
                    />
                  );
                }
                return (
                  <video
                    key={att.id}
                    controls
                    preload="metadata"
                    src={src}
                    data-testid="chat-inline-video"
                    className="max-h-[380px] w-auto max-w-full rounded-xl border border-zv-line-subtle/60 bg-zv-sunken/40 object-contain"
                  />
                );
              })}
            </div>
          )}

          {/* Footer Audio Attachments */}
          {audioAttachments.length > 0 && (
            <div className="flex flex-col gap-1.5" data-testid="chat-audio-attachments">
              {audioAttachments.map((att) => {
                const src = resolveAttachmentSource(att);
                if (!src) {
                  return (
                    <InlineFilePill
                      key={att.id}
                      attachment={att}
                      downloadFileLabel={downloadFileLabel}
                      openInFilesLabel={openInFilesLabel}
                      openExternalLabel={openExternalLabel}
                      onOpenInFiles={onOpenInFiles}
                      onOpenFileExternal={onOpenFileExternal}
                    />
                  );
                }
                return <InlineAudioPill key={att.id} src={src} name={att.name} />;
              })}
            </div>
          )}

          {/* Footer Document / File Pill Chips */}
          {fileAttachments.length > 0 && (
            <div
              className="flex flex-wrap items-center gap-1.5"
              data-testid="chat-file-attachments"
            >
              {fileAttachments.map((att) => (
                <InlineFilePill
                  key={att.id}
                  attachment={att}
                  downloadFileLabel={downloadFileLabel}
                  openInFilesLabel={openInFilesLabel}
                  openExternalLabel={openExternalLabel}
                  onOpenInFiles={onOpenInFiles}
                  onOpenFileExternal={onOpenFileExternal}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Inline Living Surface Widgets attached by ID */}
      {remainingWidgetIds.length > 0 && renderWidget && (
        <div className="my-1 flex flex-col gap-2" data-testid="chat-inline-widgets">
          {remainingWidgetIds.map((widgetId) => {
            const wKey = `${uniquePrefix}-widget-${widgetId}`;
            return <div key={wKey}>{renderWidget(widgetId, wKey)}</div>;
          })}
        </div>
      )}

      {/* Self-contained Media Lightbox fallback when parent does not manage one */}
      {!onOpenLightbox && (
        <MediaLightbox
          item={internalLightboxItem}
          onClose={() => setInternalLightboxItem(null)}
          onOpenUrl={onOpenUrl}
          onOpenExternalUrl={onOpenExternalUrl}
        />
      )}
    </div>
  );
};

/**
 * Memoized message body: with 100+ messages on screen, a parent re-render
 * (for example one streaming token) must not re-parse markdown or re-run
 * KaTeX for every settled message. The comparator above keeps this safe:
 * any real content or callback change still re-renders.
 */
export const RichMessageBody = memo(RichMessageBodyInner, richMessageBodyPropsEqual);
