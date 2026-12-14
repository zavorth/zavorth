import React, { useState } from 'react';
import { Icon } from '../../../icons';
import { useTranslator } from '../../../i18n';
import {
  buildMapMarkerUrl,
  type MapEmbedSpec,
} from './richEmbedParsers';

export interface MapEmbedProps {
  readonly spec: MapEmbedSpec;
  /** Opens an external URL (host-managed browser); defaults to a plain link. */
  readonly onOpenUrl?: ((url: string) => void) | undefined;
}

/**
 * Marker list for `zv-map` payloads plus the canonical OpenStreetMap link
 * per marker. Tiles are deliberately not fetched: the list is the content,
 * and the link is the honest way out to a real map.
 */
export const MapEmbed: React.FC<MapEmbedProps> = ({ spec, onOpenUrl }) => {
  const t = useTranslator();
  const [selectedId, setSelectedId] = useState<string | null>(spec.markers[0]?.id ?? null);
  const selected = spec.markers.find((marker) => marker.id === selectedId) ?? spec.markers[0] ?? null;

  return (
    <div
      data-testid="rich-embed-map"
      className="my-3 overflow-hidden rounded-xl border border-zv-line/55 bg-zv-raised/35"
    >
      <div className="flex items-center justify-between gap-2 border-b border-zv-line/45 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon name="chrome.pin" size={13} className="text-zv-muted shrink-0" />
          <div className="min-w-0">
            <div className="truncate text-[12.5px] font-medium text-zv-primary">
              {spec.title || t('chat.embed.mapTitle')}
            </div>
            {spec.region && <div className="truncate text-[11px] text-zv-muted">{spec.region}</div>}
          </div>
        </div>
        <span className="shrink-0 rounded-full border border-zv-line bg-zv-sunken/60 px-2 py-0.5 text-[11px] text-zv-secondary tabular-nums">
          {spec.markers.length}
        </span>
      </div>

      <div className="flex flex-col gap-1 p-2">
        {spec.markers.map((marker) => {
          const isSelected = selected?.id === marker.id;
          return (
            <button
              key={marker.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedId(marker.id)}
              className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'border-zv-primary/40 bg-zv-overlay text-zv-primary'
                  : 'border-zv-line-subtle/60 bg-transparent text-zv-secondary hover:bg-zv-hover'
              }`}
            >
              <Icon name="chrome.pin" size={13} className="mt-0.5 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-medium leading-snug">{marker.label}</span>
                {marker.description && (
                  <span className="block truncate text-[11px] text-zv-muted">{marker.description}</span>
                )}
              </span>
              <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-zv-muted">
                {marker.lat.toFixed(3)}, {marker.lng.toFixed(3)}
              </span>
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="flex items-center justify-between gap-2 border-t border-zv-line/45 px-3 py-2">
          <span className="min-w-0 truncate text-[11.5px] text-zv-secondary">{selected.label}</span>
          {onOpenUrl ? (
            <button
              type="button"
              data-testid="map-marker-open"
              onClick={() => onOpenUrl(buildMapMarkerUrl(selected))}
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium text-zv-accent transition-colors hover:bg-zv-hover cursor-pointer"
            >
              {t('chat.embed.openExternal')}
            </button>
          ) : (
            <a
              data-testid="map-marker-open"
              href={buildMapMarkerUrl(selected)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium text-zv-accent transition-colors hover:bg-zv-hover"
            >
              {t('chat.embed.openExternal')}
            </a>
          )}
        </div>
      )}
    </div>
  );
};
