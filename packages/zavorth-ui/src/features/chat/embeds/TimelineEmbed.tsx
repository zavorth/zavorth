import React from 'react';
import { EmbedCard } from './EmbedCard';
import type { TimelineEmbedSpec } from './richEmbedParsers';

export interface TimelineEmbedProps {
  readonly spec: TimelineEmbedSpec;
}

/** Vertical chronological list for `zv-timeline` payloads. */
export const TimelineEmbed: React.FC<TimelineEmbedProps> = ({ spec }) => (
  <EmbedCard testId="rich-embed-timeline" title={spec.title} iconName="chrome.clock">
    <ol className="relative ml-4 border-l border-zv-line/70 py-3 pl-5 pr-4">
      {spec.events.map((event, index) => (
        <li key={`${event.title}-${index}`} className="relative pb-3 last:pb-0">
          <span
            aria-hidden="true"
            className="absolute -left-[25px] top-1 size-2 rounded-full bg-zv-accent ring-4 ring-zv-raised"
          />
          {event.time && (
            <div className="font-mono text-[10.5px] uppercase tracking-wide text-zv-muted">{event.time}</div>
          )}
          <div className="text-[12.5px] font-medium leading-snug text-zv-primary">{event.title}</div>
          {event.description && (
            <div className="mt-0.5 text-[12px] leading-relaxed text-zv-secondary">{event.description}</div>
          )}
        </li>
      ))}
    </ol>
  </EmbedCard>
);
