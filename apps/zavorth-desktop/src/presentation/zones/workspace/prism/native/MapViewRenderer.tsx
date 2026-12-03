import React, { useMemo, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import { IconMapPin } from '@tabler/icons-react';
import { setDesktopWidgetState } from '@/core/prism/widgetsStore';
import {
  isRecord,
  mapMarkerCandidates,
  parseMapMarkers,
  parseMapRegion,
  type MapMarker,
} from '@/core/prism/specs';
import type { NativeRendererProps } from './types';

export const MapViewRenderer: React.FC<NativeRendererProps> = ({ widget, onSendIntent }) => {
  const t = useTranslator();
  const report = isRecord(widget.report) ? widget.report : {};
  const markers = useMemo(() => parseMapMarkers(mapMarkerCandidates(report)), [report]);
  const region = parseMapRegion(report);

  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (typeof widget.state?.selectedMarkerId === 'string') {
      return widget.state.selectedMarkerId;
    }
    return markers[0]?.id ?? null;
  });

  const selectedMarker = markers.find((marker) => marker.id === selectedId) ?? markers[0] ?? null;

  const handleSelect = (marker: MapMarker): void => {
    setSelectedId(marker.id);
    setDesktopWidgetState(widget.id, { selectedMarkerId: marker.id });
    onSendIntent(`${marker.label} (${marker.lat.toFixed(4)}, ${marker.lng.toFixed(4)})`);
  };

  return (
    <div className="flex flex-col gap-3 p-4" data-testid="native-prism-map-view">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h4 className="truncate text-[13.5px] font-semibold text-zv-primary">{widget.title}</h4>
          {region && <p className="truncate text-[11.5px] text-zv-muted">{region}</p>}
        </div>
        <span className="shrink-0 rounded-full border border-zv-line bg-zv-sunken px-2 py-0.5 text-[11px] text-zv-secondary">
          {markers.length}
        </span>
      </div>

      {markers.length === 0 ? (
        <div className="py-4 text-center text-[12px] text-zv-muted">
          {t('prism.widget.empty.map')}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-1.5">
          {markers.map((marker) => {
            const isSelected = selectedMarker?.id === marker.id;
            return (
              <button
                key={marker.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelect(marker)}
                className={`flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                  isSelected
                    ? 'border-zv-primary/40 bg-zv-overlay text-zv-primary'
                    : 'border-zv-line/60 bg-zv-sunken/50 text-zv-secondary hover:bg-zv-hover'
                }`}
                data-testid={`map-marker-${marker.id}`}
              >
                <IconMapPin
                  size={14}
                  className={`mt-0.5 shrink-0 ${isSelected ? 'text-zv-primary' : 'text-zv-muted'}`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[12.5px] font-medium">{marker.label}</span>
                    <span className="shrink-0 font-mono text-[11px] text-zv-muted">
                      {marker.lat.toFixed(3)}, {marker.lng.toFixed(3)}
                    </span>
                  </div>
                  {marker.description && (
                    <p className="mt-0.5 line-clamp-2 text-[11.5px] text-zv-muted">
                      {marker.description}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
