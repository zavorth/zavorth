import React from 'react';
import { Icon } from '../../../icons';
import type { TimelineEmbedSpec } from './richEmbedParsers';

export interface TimelineEmbedProps {
  readonly spec: TimelineEmbedSpec;
}

/** Vertical chronological list for `zv-timeline` payloads. */
export const TimelineEmbed: React.FC<TimelineEmbedProps> = ({ spec }) => {
  return (
    <div
      data-testid="rich-embed-timeline"
      className="my-3 rounded-xl border border-zv-line/55 bg-zv-raised/35 px-4 py-3"
    >
      {spec.title && (
        <div className="mb-2 flex items-center gap-2 text-[12.5px] font-medium text-zv-primary">
          <Icon name="chrome.clock" size={13} className="text-zv-muted shrink-0" />
          <span className="truncate">{spec.title}</span>
        </div>
      )}
      <ol className="relative ml-1.5 border-l border-zv-line/70 pl-5">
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
    </div>
  );
};
