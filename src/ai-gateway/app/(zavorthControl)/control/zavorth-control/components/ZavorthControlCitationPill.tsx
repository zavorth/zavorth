'use client';

import React, { useState } from 'react';
import { IconWorld } from '@tabler/icons-react';

export interface ParsedCitationData {
  id: string;
  url: string;
  title: string;
  domain: string;
  brandKey?: string;
  faviconUrl?: string;
}

export function parseCitationAttrs(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pairRe = /([a-zA-Z0-9_-]+)=(?:"([^"]*)"|'([^']*)'|(\S+))/g;
  let match: RegExpExecArray | null;

  while ((match = pairRe.exec(rawAttrs)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = val;
  }

  return attrs;
}

export function resolveCitationData(rawAttrs: string): ParsedCitationData | null {
  const attrs = parseCitationAttrs(rawAttrs);
  const url = attrs.url?.trim();
  if (!url) return null;

  let domain = attrs.domain?.trim() ?? '';
  if (!domain) {
    try {
      domain = new URL(url).hostname.replace(/^www\./i, '');
    } catch {
      domain = 'web';
    }
  }

  const rawTitle = attrs.title?.trim();
  const title = rawTitle && rawTitle.length > 0 ? rawTitle : domain || 'Source';
  const id = attrs.id?.trim() || '1';
  const brandKey = attrs.brand?.trim() || attrs.brandkey?.trim();
  const faviconUrl =
    attrs.favicon?.trim() ||
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;

  return {
    id,
    url,
    title,
    domain,
    brandKey,
    faviconUrl,
  };
}

export interface ZavorthControlCitationPillProps {
  rawAttrs: string;
}

export function ZavorthControlCitationPill({ rawAttrs }: ZavorthControlCitationPillProps) {
  const [imageError, setImageError] = useState(false);
  const data = resolveCitationData(rawAttrs);

  if (!data) return null;

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    window.open(data.url, '_blank', 'noopener,noreferrer');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      window.open(data.url, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <span
      className="zv-citation-pill"
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      role="link"
      tabIndex={0}
      title={`${data.title} (${data.url})`}
    >
      {!imageError && data.faviconUrl ? (
        <img
          src={data.faviconUrl}
          alt=""
          aria-hidden="true"
          className="zv-citation-pill__icon"
          loading="lazy"
          onError={() => setImageError(true)}
        />
      ) : (
        <IconWorld size={12} strokeWidth={1.5} className="zv-citation-pill__fallback" aria-hidden="true" />
      )}
      <span className="zv-citation-pill__label">{data.title}</span>
    </span>
  );
}

const CITATION_REGEX = /::citation\{([^}]+)\}/gi;

export function renderTextWithCitations(text: string): React.ReactNode {
  if (!text || !text.includes('::citation')) {
    return text;
  }

  const elements: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  CITATION_REGEX.lastIndex = 0;
  while ((match = CITATION_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      elements.push(text.slice(lastIndex, match.index));
    }

    const rawAttrs = match[1];
    elements.push(
      <ZavorthControlCitationPill
        key={`cite-${match.index}-${rawAttrs.slice(0, 20)}`}
        rawAttrs={rawAttrs}
      />
    );

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    elements.push(text.slice(lastIndex));
  }

  return elements;
}
