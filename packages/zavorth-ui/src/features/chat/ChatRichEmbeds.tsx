import React, { useMemo, useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';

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

export interface RichDiagramEmbedProps {
  readonly kind: 'mermaid' | 'svg';
  readonly code: string;
}

export const RichDiagramEmbed: React.FC<RichDiagramEmbedProps> = ({ kind, code }) => {
  const t = useTranslator();
  const [mode, setMode] = useState<'visual' | 'code'>('visual');
  const [copied, setCopied] = useState(false);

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
      ? (mermaidGraph?.nodes.length ?? 0) > 0
      : safeSvg !== null;

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(code);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const renderMermaidDiagram = () => {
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
  const [loaded, setLoaded] = useState(false);

  const youtubeId = extractYouTubeVideoId(url);
  const mapCoords = youtubeId ? null : extractMapCoordinates(url);

  if (!youtubeId && !mapCoords) return null;

  const isYoutube = youtubeId !== null;
  const embedSrc = isYoutube
    ? `https://www.youtube-nocookie.com/embed/${youtubeId}`
    : (() => {
        const delta = 0.02;
        const { lat, lng } = mapCoords!;
        const bbox = `${lng - delta},${lat - delta},${lng + delta},${lat + delta}`;
        return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${lat},${lng}`;
      })();

  return (
    <div
      data-testid={isYoutube ? 'rich-embed-youtube' : 'rich-embed-map'}
      className="my-2.5 rounded-xl border border-zv-line bg-zv-surface/50 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-zv-line/70 bg-zv-raised/70 text-[11.5px]">
        <div className="flex items-center gap-2 min-w-0">
          <Icon name={isYoutube ? 'chrome.player-play' : 'chrome.world'} size={13} className="text-zv-accent shrink-0" />
          <span className="font-medium text-zv-primary truncate">
            {isYoutube ? t('chat.embed.youtubeTitle') : t('chat.embed.mapTitle')}
          </span>
          {mapCoords && (
            <span className="font-mono text-[10.5px] text-zv-muted shrink-0">
              {mapCoords.lat.toFixed(4)}, {mapCoords.lng.toFixed(4)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!loaded && (
            <button
              type="button"
              data-testid="rich-embed-load-btn"
              onClick={() => setLoaded(true)}
              className="rounded-md bg-zv-primary px-2.5 py-0.5 text-[11px] font-medium text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
            >
              {t('chat.embed.loadEmbed')}
            </button>
          )}
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (onOpenExternal) {
                e.preventDefault();
                onOpenExternal(url);
              }
            }}
            className="rounded-md border border-zv-line bg-zv-canvas px-2 py-0.5 text-[11px] text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors"
          >
            {t('chat.embed.openExternal')}
          </a>
        </div>
      </div>

      {loaded && (
        <div className="aspect-video w-full bg-zv-canvas">
          <iframe
            src={embedSrc}
            title={isYoutube ? t('chat.embed.youtubeTitle') : t('chat.embed.mapTitle')}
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
