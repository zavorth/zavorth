import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';

/** Injects theme CSS variables into HTML artifact documents so live previews match host surfaces. */
export function injectThemePrelude(
  rawHtml: string,
  tokens?: { readonly bgEditor?: string; readonly textPrimary?: string; readonly border?: string },
): string {
  const bg = tokens?.bgEditor || '#0d1117';
  const text = tokens?.textPrimary || '#c9d1d9';
  const border = tokens?.border || '#30363d';

  const styleTag = `
<style id="zavorth-theme-prelude">
  :root {
    --ui-bg-editor: ${bg};
    --ui-text-primary: ${text};
    --ui-border: ${border};
  }
  html, body {
    background-color: ${bg} !important;
    color: ${text} !important;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    margin: 0;
    padding: 12px;
  }
</style>
`;

  if (rawHtml.includes('</head>')) {
    return rawHtml.replace('</head>', `${styleTag}</head>`);
  }
  return `${styleTag}${rawHtml}`;
}

export interface ParsedMermaidNode {
  readonly id: string;
  readonly label: string;
}

export interface ParsedMermaidEdge {
  readonly from: string;
  readonly to: string;
  readonly label?: string;
}

export interface ParsedMermaidGraph {
  readonly diagramType: string;
  readonly nodes: readonly ParsedMermaidNode[];
  readonly edges: readonly ParsedMermaidEdge[];
}

export interface ParsedMapCoordinates {
  readonly lat: number;
  readonly lng: number;
  readonly zoom: number;
  readonly sourceUrl: string;
}

const MAX_MERMAID_NODES = 24;

/** Extracts a validated 11-char YouTube video ID from standard, short, or Shorts URLs. */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    let candidate = '';
    if (host === 'youtu.be') {
      candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname === '/watch') {
        candidate = parsed.searchParams.get('v') ?? '';
      } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/')) {
        candidate = parsed.pathname.split('/')[2] ?? '';
      }
    }
    return /^[A-Za-z0-9_-]{11}$/.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

/** Extracts validated geographic coordinates from Google Maps or OpenStreetMap URLs. */
export function extractMapCoordinates(rawUrl: string): ParsedMapCoordinates | null {
  try {
    const trimmed = rawUrl.trim();
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();

    if (host.includes('openstreetmap.org')) {
      const hashMatch = /#map=(\d{1,2})\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/.exec(parsed.hash);
      if (hashMatch) {
        const zoom = Number(hashMatch[1]);
        const lat = Number(hashMatch[2]);
        const lng = Number(hashMatch[3]);
        if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          return { lat, lng, zoom: Math.max(2, Math.min(18, zoom)), sourceUrl: trimmed };
        }
      }
    }

    if (host.includes('google.') && parsed.pathname.includes('/maps')) {
      const atMatch = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d{1,2})z)?/.exec(trimmed);
      if (atMatch) {
        const lat = Number(atMatch[1]);
        const lng = Number(atMatch[2]);
        const zoom = atMatch[3] ? Number(atMatch[3]) : 13;
        if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          return { lat, lng, zoom: Math.max(2, Math.min(18, zoom)), sourceUrl: trimmed };
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}

/** Strictly sanitizes inline SVG markup by stripping scripts, foreignObject, event handlers, and javascript: URIs. */
export function sanitizeSvgMarkup(rawSvg: string): string | null {
  const trimmed = rawSvg.trim();
  const openTag = `${'<'}svg`;
  const closeTag = `${'<'}/svg>`;
  if (!trimmed.toLowerCase().startsWith(openTag)) {
    return null;
  }
  const nextChar = trimmed.charAt(openTag.length);
  if (nextChar !== ' ' && nextChar !== '>' && nextChar !== '\n' && nextChar !== '\t') {
    return null;
  }
  const cleaned = trimmed
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
  return cleaned.toLowerCase().includes(closeTag) ? cleaned : null;
}

function cleanNodeToken(raw: string): ParsedMermaidNode {
  const trimmed = raw.trim();
  const bracketMatch = /^([A-Za-z0-9_.-]+)\s*[[({"]+([^\]})"]+)[\]})"]+$/.exec(trimmed);
  if (bracketMatch) {
    return {
      id: bracketMatch[1]!,
      label: bracketMatch[2]!.replace(/^["']|["']$/g, '').trim(),
    };
  }
  const cleanId = trimmed.replace(/[^A-Za-z0-9_.-]/g, '') || 'node';
  return { id: cleanId, label: trimmed };
}

/** Parses common Mermaid flowchart / graph / sequence edges locally without external CDN calls. */
export function parseMermaidGraph(source: string): ParsedMermaidGraph {
  const lines = source
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('%%'));

  const diagramType = lines[0]?.split(/\s+/)[0] || 'flowchart';
  const nodeMap = new Map<string, ParsedMermaidNode>();
  const edges: ParsedMermaidEdge[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i]!;
    const arrowMatch = /^(.+?)\s*(?:-->|-.->|==>|->|-->>|->>)\s*(?:\|([^|]+)\|)?\s*(.+?)(?:\s*:\s*(.+))?$/.exec(
      line,
    );
    if (!arrowMatch) continue;
    const fromNode = cleanNodeToken(arrowMatch[1]!);
    const toNode = cleanNodeToken(arrowMatch[3]!);
    const edgeLabel = (arrowMatch[2] ?? arrowMatch[4] ?? '').trim() || undefined;

    if (!nodeMap.has(fromNode.id) && nodeMap.size < MAX_MERMAID_NODES) {
      nodeMap.set(fromNode.id, fromNode);
    } else if (nodeMap.has(fromNode.id) && fromNode.label !== fromNode.id) {
      nodeMap.set(fromNode.id, fromNode);
    }

    if (!nodeMap.has(toNode.id) && nodeMap.size < MAX_MERMAID_NODES) {
      nodeMap.set(toNode.id, toNode);
    } else if (nodeMap.has(toNode.id) && toNode.label !== toNode.id) {
      nodeMap.set(toNode.id, toNode);
    }

    if (nodeMap.has(fromNode.id) && nodeMap.has(toNode.id)) {
      edges.push({ from: fromNode.id, to: toNode.id, ...(edgeLabel ? { label: edgeLabel } : {}) });
    }
  }

  return {
    diagramType,
    nodes: [...nodeMap.values()],
    edges,
  };
}

export const EMBED_CONSENT_STORAGE_KEY = 'zavorth.embed.consent.v1';

export type RichEmbedProviderKind =
  | 'youtube'
  | 'vimeo'
  | 'spotify'
  | 'twitter'
  | 'instagram'
  | 'tiktok'
  | 'pinterest'
  | 'map';

export interface ResolvedRichEmbed {
  readonly provider: RichEmbedProviderKind;
  readonly host: string;
  readonly title: string;
  readonly embedSrc: string | null;
  readonly coords?: ParsedMapCoordinates;
}

export function getEmbedConsentHosts(): readonly string[] {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(EMBED_CONSENT_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
      : [];
  } catch {
    return [];
  }
}

export function setEmbedHostConsent(host: string, allowed: boolean): readonly string[] {
  const normalized = host.trim().toLowerCase();
  const next = new Set(getEmbedConsentHosts());
  if (normalized) {
    if (allowed) next.add(normalized);
    else next.delete(normalized);
  }
  const list = Array.from(next).sort();
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(EMBED_CONSENT_STORAGE_KEY, JSON.stringify(list));
    } catch {
      // Ignore storage quota restrictions.
    }
  }
  return list;
}

export function clearAllEmbedConsents(): void {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.removeItem(EMBED_CONSENT_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
}

/** Resolves 8 rich media/map URL providers into sandboxed embed targets. */
export function resolveRichEmbedTarget(rawUrl: string): ResolvedRichEmbed | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    const youtubeId = extractYouTubeVideoId(rawUrl);
    if (youtubeId) {
      return {
        provider: 'youtube',
        host,
        title: 'YouTube',
        embedSrc: `https://www.youtube-nocookie.com/embed/${youtubeId}`,
      };
    }

    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const match = /\/(?:video\/)?(\d{5,15})/.exec(parsed.pathname);
      if (match?.[1]) {
        return {
          provider: 'vimeo',
          host,
          title: 'Vimeo',
          embedSrc: `https://player.vimeo.com/video/${match[1]}`,
        };
      }
    }

    if (host === 'open.spotify.com') {
      const match = /^\/(track|album|playlist|episode|show)\/([A-Za-z0-9]+)/.exec(parsed.pathname);
      if (match?.[1] && match?.[2]) {
        return {
          provider: 'spotify',
          host,
          title: 'Spotify',
          embedSrc: `https://open.spotify.com/embed/${match[1]}/${match[2]}?theme=0`,
        };
      }
    }

    if (host === 'twitter.com' || host === 'x.com' || host === 'mobile.twitter.com') {
      const match = /^\/([A-Za-z0-9_]+)\/status\/(\d+)/.exec(parsed.pathname);
      if (match?.[1] && match?.[2]) {
        return {
          provider: 'twitter',
          host,
          title: `X / @${match[1]}`,
          embedSrc: `https://platform.twitter.com/embed/Tweet.html?id=${match[2]}`,
        };
      }
    }

    if (host === 'instagram.com') {
      const match = /^\/(p|reel|tv)\/([A-Za-z0-9_-]+)/.exec(parsed.pathname);
      if (match?.[1] && match?.[2]) {
        return {
          provider: 'instagram',
          host,
          title: 'Instagram',
          embedSrc: `https://www.instagram.com/${match[1]}/${match[2]}/embed`,
        };
      }
    }

    if (host === 'tiktok.com' || host === 'vm.tiktok.com') {
      const match = /\/video\/(\d+)/.exec(parsed.pathname);
      if (match?.[1]) {
        return {
          provider: 'tiktok',
          host,
          title: 'TikTok',
          embedSrc: `https://www.tiktok.com/embed/v2/${match[1]}`,
        };
      }
    }

    if (host.includes('pinterest.')) {
      const match = /\/pin\/(\d+)/.exec(parsed.pathname);
      if (match?.[1]) {
        return {
          provider: 'pinterest',
          host,
          title: 'Pinterest',
          embedSrc: `https://assets.pinterest.com/ext/embed.html?id=${match[1]}`,
        };
      }
    }

    const mapCoords = extractMapCoordinates(rawUrl);
    if (mapCoords) {
      const delta = 0.02;
      const bbox = `${mapCoords.lng - delta},${mapCoords.lat - delta},${mapCoords.lng + delta},${mapCoords.lat + delta}`;
      return {
        provider: 'map',
        host,
        title: 'Map',
        embedSrc: `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${mapCoords.lat},${mapCoords.lng}`,
        coords: mapCoords,
      };
    }

    return null;
  } catch {
    return null;
  }
}

export interface RichDiagramEmbedProps {
  readonly kind: 'mermaid' | 'svg';
  readonly code: string;
}

export const RichDiagramEmbed: React.FC<RichDiagramEmbedProps> = ({ kind, code }) => {
  const t = useTranslator();
  const [mode, setMode] = useState<'visual' | 'code'>('visual');
  const [copied, setCopied] = useState(false);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [mermaidSvg, setMermaidSvg] = useState<string | null>(null);

  useEffect(() => {
    if (kind !== 'mermaid') {
      setMermaidSvg(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      if (typeof document === 'undefined' || typeof SVGElement === 'undefined') return;
      try {
        const mod = await import('mermaid');
        const mermaidApi = mod.default;
        const darkMode = document.documentElement.getAttribute('data-zv-mode') !== 'light';
        mermaidApi.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: darkMode ? 'dark' : 'default',
        });
        const diagramId = `zv-mmd-${Math.random().toString(36).slice(2, 10)}`;
        const result = await mermaidApi.render(diagramId, code);
        if (!cancelled && result?.svg && !result.svg.includes('Syntax error')) {
          setMermaidSvg(sanitizeSvgMarkup(result.svg) ?? result.svg);
        }
      } catch {
        if (!cancelled) {
          setMermaidSvg(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kind, code]);

  const mermaidGraph = useMemo(
    () => (kind === 'mermaid' ? parseMermaidGraph(code) : null),
    [kind, code],
  );
  const safeSvg = useMemo(
    () => (kind === 'svg' ? sanitizeSvgMarkup(code) : null),
    [kind, code],
  );

  const canShowVisual =
    kind === 'mermaid'
      ? Boolean(mermaidSvg) || (mermaidGraph?.nodes.length ?? 0) > 0
      : safeSvg !== null;

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(code);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const renderMermaidDiagram = () => {
    if (mermaidSvg) {
      return (
        <div
          data-testid="rich-embed-mermaid-svg"
          data-mermaid-engine="mermaid-svg"
          role="img"
          aria-label={t('chat.embed.mermaidTitle')}
          className="max-w-full overflow-auto"
          dangerouslySetInnerHTML={{ __html: mermaidSvg }}
        />
      );
    }
    if (!mermaidGraph || mermaidGraph.nodes.length === 0) return null;
    const nodeLabels = new Map(mermaidGraph.nodes.map((n) => [n.id, n.label]));

    return (
      <div
        data-testid="rich-embed-mermaid-svg"
        role="img"
        aria-label={t('chat.embed.mermaidTitle')}
        className="w-full space-y-3"
      >
        <div className="flex flex-wrap items-center justify-center gap-2">
          {mermaidGraph.edges.length > 0
            ? mermaidGraph.edges.map((edge, idx) => (
                <div
                  key={`${edge.from}-${edge.to}-${idx}`}
                  className="inline-flex items-center gap-2 rounded-xl border border-zv-line/65 bg-zv-surface/40 px-2.5 py-2"
                >
                  <span className="rounded-lg border border-zv-line bg-zv-raised px-2.5 py-1 text-[12px] font-medium text-zv-primary shadow-xs">
                    {nodeLabels.get(edge.from) ?? edge.from}
                  </span>
                  <div className="flex flex-col items-center px-1 text-zv-muted">
                    {edge.label && (
                      <span className="text-[10px] font-mono text-zv-muted leading-none mb-0.5">
                        {edge.label}
                      </span>
                    )}
                    <span className="text-[12px] leading-none" aria-hidden="true">
                      →
                    </span>
                  </div>
                  <span className="rounded-lg border border-zv-line bg-zv-raised px-2.5 py-1 text-[12px] font-medium text-zv-primary shadow-xs">
                    {nodeLabels.get(edge.to) ?? edge.to}
                  </span>
                </div>
              ))
            : mermaidGraph.nodes.map((node) => (
                <span
                  key={node.id}
                  className="rounded-lg border border-zv-line bg-zv-raised px-3 py-1.5 text-[12px] font-medium text-zv-primary shadow-xs"
                >
                  {node.label}
                </span>
              ))}
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid={`rich-embed-${kind}`}
      className="my-3 rounded-xl border border-zv-line bg-zv-surface/40 overflow-hidden shadow-zv-sm"
    >
      <div className="h-8 px-3 bg-zv-raised border-b border-zv-line flex items-center justify-between gap-2 text-[11px] text-zv-muted select-none">
        <span className="font-medium text-zv-secondary">
          {kind === 'mermaid' ? t('chat.embed.mermaidTitle') : t('chat.embed.svgTitle')}
        </span>

        <div className="flex items-center gap-1.5">
          {canShowVisual && mode === 'visual' && (
            <div
              data-testid={`rich-embed-${kind}-zoom`}
              className="inline-flex items-center rounded-md border border-zv-line bg-zv-canvas px-1 text-[10px]"
            >
              <button
                type="button"
                data-testid="rich-diagram-zoom-out"
                aria-label={t('starmap.zoomOut')}
                onClick={() => setZoomPct((z) => Math.max(50, z - 25))}
                className="px-1 py-0.5 hover:text-zv-primary cursor-pointer"
              >
                -
              </button>
              <button
                type="button"
                aria-label="Reset zoom"
                onClick={() => setZoomPct(100)}
                className="px-1 py-0.5 font-mono text-zv-secondary cursor-pointer"
              >
                {zoomPct}%
              </button>
              <button
                type="button"
                data-testid="rich-diagram-zoom-in"
                aria-label={t('starmap.zoomIn')}
                onClick={() => setZoomPct((z) => Math.min(200, z + 25))}
                className="px-1 py-0.5 hover:text-zv-primary cursor-pointer"
              >
                +
              </button>
            </div>
          )}

          {canShowVisual && (
            <div className="inline-flex rounded-md border border-zv-line bg-zv-canvas p-0.5 text-[10.5px]">
              <button
                type="button"
                data-testid={`rich-embed-${kind}-visual-tab`}
                onClick={() => setMode('visual')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                  mode === 'visual' ? 'bg-zv-raised text-zv-primary font-medium' : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {kind === 'mermaid' ? t('chat.embed.diagram') : t('chat.embed.preview')}
              </button>
              <button
                type="button"
                data-testid={`rich-embed-${kind}-code-tab`}
                onClick={() => setMode('code')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                  mode === 'code' ? 'bg-zv-raised text-zv-primary font-medium' : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {t('chat.embed.code')}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="px-1.5 py-0.5 hover:text-zv-primary transition-colors cursor-pointer flex items-center gap-1 text-[10.5px] rounded hover:bg-zv-hover"
          >
            <Icon name={copied ? 'chrome.check' : 'chrome.copy'} size={11} />
            <span>{copied ? t('action.copied') : t('action.copy')}</span>
          </button>
        </div>
      </div>

      {canShowVisual && mode === 'visual' ? (
        <div className="p-4 bg-zv-canvas flex items-center justify-center overflow-auto">
          <div
            className="transition-transform origin-center"
            style={{ transform: zoomPct === 100 ? undefined : `scale(${zoomPct / 100})` }}
          >
            {kind === 'mermaid' ? (
              renderMermaidDiagram()
            ) : (
              <div
                data-testid="rich-embed-svg-preview"
                className="max-w-full max-h-[340px] overflow-auto"
                dangerouslySetInnerHTML={{ __html: safeSvg ?? '' }}
              />
            )}
          </div>
        </div>
      ) : (
        <pre className="p-3 m-0 max-h-[420px] overflow-auto bg-zv-code font-mono text-[12px] leading-[20px] text-zv-code-plain whitespace-pre-wrap break-words">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
};

export interface RichUrlEmbedCardProps {
  readonly url: string;
  readonly onOpenExternal?: ((url: string) => void) | undefined;
}

export const RichUrlEmbedCard: React.FC<RichUrlEmbedCardProps> = ({ url, onOpenExternal }) => {
  const t = useTranslator();
  const resolved = useMemo(() => resolveRichEmbedTarget(url), [url]);
  const [loaded, setLoaded] = useState<boolean>(() =>
    resolved ? getEmbedConsentHosts().includes(resolved.host) : false,
  );
  const [alwaysAllowed, setAlwaysAllowed] = useState<boolean>(() =>
    resolved ? getEmbedConsentHosts().includes(resolved.host) : false,
  );

  if (!resolved) return null;

  const isYoutube = resolved.provider === 'youtube';
  const isMap = resolved.provider === 'map';
  const cardTitle = isYoutube
    ? t('chat.embed.youtubeTitle')
    : isMap
      ? t('chat.embed.mapTitle')
      : resolved.title;

  const openExternalLink = () => {
    if (onOpenExternal) {
      onOpenExternal(url);
      return;
    }
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const toggleTrustHost = () => {
    const next = !alwaysAllowed;
    setEmbedHostConsent(resolved.host, next);
    setAlwaysAllowed(next);
    if (next) setLoaded(true);
  };

  const providerIcon =
    isYoutube || resolved.provider === 'vimeo' || resolved.provider === 'tiktok'
      ? 'chrome.player-play'
      : 'chrome.world';

  if (!loaded) {
    return (
      <article
        data-testid={`rich-embed-${resolved.provider}`}
        aria-label={t('approval.title')}
        className="my-2.5 rounded-xl border border-zv-line bg-zv-raised shadow-zv-sm overflow-hidden"
      >
        <div className="flex items-start gap-3 px-3.5 py-3">
          <span
            aria-hidden="true"
            className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zv-line-subtle bg-zv-sunken text-zv-primary"
          >
            <Icon name={providerIcon} size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-[13px] font-medium text-zv-primary truncate">{cardTitle}</h3>
              <span className="rounded-md border border-zv-line-subtle bg-zv-sunken px-1.5 py-0.5 text-[10.5px] font-medium text-zv-muted">
                {resolved.host}
              </span>
            </div>
            <p className="mt-0.5 text-[11.5px] text-zv-muted truncate font-mono">
              {url}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-zv-line-subtle bg-zv-canvas/60 px-3.5 py-2">
          <span className="text-[11px] text-zv-muted truncate">
            {t('approval.title')}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={openExternalLink}
              className="rounded-lg px-2.5 py-1 text-[11.5px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            >
              {t('chat.embed.openExternal')}
            </button>
            <button
              type="button"
              data-testid="rich-embed-trust-host-btn"
              aria-pressed={alwaysAllowed}
              onClick={toggleTrustHost}
              className="rounded-lg border border-zv-line bg-zv-raised px-2.5 py-1 text-[11.5px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              {`${t('action.approve')}: ${resolved.host}`}
            </button>
            <button
              type="button"
              data-testid="rich-embed-load-btn"
              onClick={() => setLoaded(true)}
              style={{
                background: 'var(--zv-alias-surface-inverse)',
                color: 'var(--zv-alias-text-inverse)',
              }}
              className="rounded-lg px-3 py-1 text-[11.5px] font-medium hover:opacity-90 transition-opacity cursor-pointer"
            >
              {t('chat.embed.loadEmbed')}
            </button>
          </div>
        </div>
      </article>
    );
  }

  return (
    <div
      data-testid={`rich-embed-${resolved.provider}`}
      className="my-2.5 rounded-xl border border-zv-line bg-zv-raised overflow-hidden shadow-zv-sm"
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-zv-line-subtle bg-zv-canvas/60 text-[12px]">
        <div className="flex items-center gap-2 min-w-0">
          <Icon name={providerIcon} size={14} className="text-zv-primary shrink-0" />
          <span className="font-medium text-zv-primary truncate">{cardTitle}</span>
          <span className="rounded-md border border-zv-line-subtle bg-zv-sunken px-1.5 py-0.5 text-[10.5px] text-zv-muted shrink-0">
            {resolved.host}
          </span>
          {resolved.coords && (
            <span className="font-mono text-[10.5px] text-zv-muted shrink-0">
              {resolved.coords.lat.toFixed(4)}, {resolved.coords.lng.toFixed(4)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="rich-embed-trust-host-btn"
            aria-pressed={alwaysAllowed}
            onClick={toggleTrustHost}
            className="rounded-lg px-2 py-1 text-[11px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            {alwaysAllowed ? `${t('conversations.approved')}: ${resolved.host}` : `${t('action.approve')}: ${resolved.host}`}
          </button>
          <button
            type="button"
            onClick={openExternalLink}
            className="rounded-lg px-2 py-1 text-[11px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            {t('chat.embed.openExternal')}
          </button>
        </div>
      </div>

      {resolved.embedSrc && (
        <div className={`${resolved.provider === 'spotify' ? 'h-[152px]' : 'aspect-video'} w-full bg-zv-canvas`}>
          <iframe
            src={resolved.embedSrc}
            title={cardTitle}
            className="w-full h-full border-0"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            referrerPolicy="no-referrer"
            loading="lazy"
          />
        </div>
      )}
    </div>
  );
};
