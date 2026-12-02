import { asFiniteNumber, asTrimmedString, isRecord } from './primitives';

/** One marker of a map widget. */
export interface MapMarker {
  readonly id: string;
  readonly label: string;
  readonly lat: number;
  readonly lng: number;
  readonly description?: string;
}

const MIN_LATITUDE = -90;
const MAX_LATITUDE = 90;
const MIN_LONGITUDE = -180;
const MAX_LONGITUDE = 180;

function isValidCoordinate(lat: number, lng: number): boolean {
  return (
    lat >= MIN_LATITUDE &&
    lat <= MAX_LATITUDE &&
    lng >= MIN_LONGITUDE &&
    lng <= MAX_LONGITUDE
  );
}

/**
 * Reads the markers of a map widget.
 *
 * A marker without finite coordinates is not placed at latitude 0, longitude
 * 0 — that is a real location in the Gulf of Guinea. Such a marker is dropped,
 * and the renderer says that no valid marker was supplied.
 */
export function parseMapMarkers(raw: unknown): MapMarker[] {
  if (!Array.isArray(raw)) return [];

  const markers: MapMarker[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const entry = raw[index];
    if (!isRecord(entry)) continue;

    const lat = asFiniteNumber(entry.lat) ?? asFiniteNumber(entry.latitude);
    const lng = asFiniteNumber(entry.lng) ?? asFiniteNumber(entry.longitude);
    if (lat === undefined || lng === undefined || !isValidCoordinate(lat, lng)) continue;

    const label =
      asTrimmedString(entry.label) ??
      asTrimmedString(entry.title) ??
      asTrimmedString(entry.name) ??
      String(index + 1);
    const description = asTrimmedString(entry.description) ?? asTrimmedString(entry.detail);

    markers.push({
      id: asTrimmedString(entry.id) ?? `marker-${index + 1}`,
      label,
      lat,
      lng,
      ...(description ? { description } : {}),
    });
  }
  return markers;
}

/** Reads the marker list from any of the shapes a map report may use. */
export function mapMarkerCandidates(report: Record<string, unknown>): unknown {
  return report.markers ?? report.locations ?? report.points;
}

/** Reads the human-readable region of a map report. */
export function parseMapRegion(report: Record<string, unknown>): string | undefined {
  return asTrimmedString(report.region) ?? asTrimmedString(report.location);
}
