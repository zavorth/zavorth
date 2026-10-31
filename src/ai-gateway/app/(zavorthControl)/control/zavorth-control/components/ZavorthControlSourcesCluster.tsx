'use client';

import React, { useMemo, useState } from 'react';
import {
  IconWorld,
  IconExternalLink,
  IconChevronDown,
  IconChevronUp,
} from '@tabler/icons-react';
import { resolveCitationData, type ParsedCitationData } from './ZavorthControlCitationPill.js';

export interface ZavorthControlSourcesClusterProps {
  text: string;
  className?: string;
}

const CITATION_FINDER_RE = /::citation\{([^}]+)\}/gi;

export function extractClusterSources(text: string): ParsedCitationData[] {
  if (!text || !text.includes('::citation')) {
    return [];
  }

  const byUrl = new Map<string, ParsedCitationData>();
  let match: RegExpExecArray | null;

  CITATION_FINDER_RE.lastIndex = 0;
  while ((match = CITATION_FINDER_RE.exec(text)) !== null) {
    const data = resolveCitationData(match[1]);
    if (data && !byUrl.has(data.url)) {
      byUrl.set(data.url, data);
    }
  }

  return Array.from(byUrl.values());
}

export function ZavorthControlSourcesCluster({ text, className }: ZavorthControlSourcesClusterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const sources = useMemo(() => extractClusterSources(text), [text]);

  if (sources.length === 0) {
    return null;
  }

  const handleOpenLink = (url: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className={`zv-sources-cluster ${className || ''}`}>
      <button
        type="button"
        className="zv-sources-cluster__trigger"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
      >
        <span className="zv-sources-cluster__icons" aria-hidden="true">
          {sources.slice(0, 3).map((s, idx) => (
            <span
              key={s.url}
              className="zv-sources-cluster__icon-wrap"
              style={{ zIndex: 3 - idx, marginLeft: idx > 0 ? '-6px' : '0' }}
            >
              {s.faviconUrl ? (
                <img
                  src={s.faviconUrl}
                  alt=""
                  className="zv-sources-cluster__mini-icon"
                  loading="lazy"
                  onError={(e) => {
                    (e.currentTarget as HTMLElement).style.display = 'none';
                  }}
                />
              ) : (
                <IconWorld size={10} strokeWidth={1.5} />
              )}
            </span>
          ))}
        </span>

        <span className="zv-sources-cluster__label">
          Sources ({sources.length})
        </span>

        {isOpen ? (
          <IconChevronUp size={12} strokeWidth={2} className="zv-sources-cluster__arrow" />
        ) : (
          <IconChevronDown size={12} strokeWidth={2} className="zv-sources-cluster__arrow" />
        )}
      </button>

      {isOpen ? (
        <div className="zv-sources-cluster__drawer">
          <div className="zv-sources-cluster__drawer-header">
            <span className="zv-sources-cluster__drawer-title">Referenced Sources</span>
            <button
              type="button"
              className="zv-sources-cluster__drawer-close"
              onClick={() => setIsOpen(false)}
            >
              Close
            </button>
          </div>

          <div className="zv-sources-cluster__list">
            {sources.map((source) => (
              <div
                key={source.url}
                className="zv-sources-cluster__item"
                onClick={(e) => handleOpenLink(source.url, e)}
                role="link"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    window.open(source.url, '_blank', 'noopener,noreferrer');
                  }
                }}
              >
                <div className="zv-sources-cluster__item-icon">
                  {source.faviconUrl ? (
                    <img
                      src={source.faviconUrl}
                      alt=""
                      className="zv-sources-cluster__item-img"
                      loading="lazy"
                      onError={(e) => {
                        (e.currentTarget as HTMLElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <IconWorld size={14} strokeWidth={1.5} />
                  )}
                </div>

                <div className="zv-sources-cluster__item-body">
                  <div className="zv-sources-cluster__item-title">{source.title}</div>
                  <div className="zv-sources-cluster__item-domain">{source.domain}</div>
                </div>

                <IconExternalLink size={13} strokeWidth={1.5} className="zv-sources-cluster__item-external" />
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
