export interface AudioTranscriptCue {
  readonly startSec: number;
  readonly endSec?: number | undefined;
  readonly speaker?: string | undefined;
  readonly text: string;
}

export interface AudioEmbedSpec {
  readonly title?: string | undefined;
  readonly src?: string | undefined;
  readonly durationSec?: number | undefined;
  readonly peaks?: readonly number[] | undefined;
  readonly transcript?: readonly AudioTranscriptCue[] | undefined;
}

export interface InteractiveTableSpec {
  readonly title?: string | undefined;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface DiffLine {
  readonly kind: 'add' | 'remove' | 'context';
  readonly oldLine: number | null;
  readonly newLine: number | null;
  readonly text: string;
}

export interface DiffHunk {
  readonly id: string;
  readonly header: string;
  readonly filePath: string;
  readonly addedCount: number;
  readonly removedCount: number;
  readonly lines: readonly DiffLine[];
}

export interface ParsedDiffDocument {
  readonly files: readonly string[];
  readonly totalAdded: number;
  readonly totalRemoved: number;
  readonly hunks: readonly DiffHunk[];
}

export interface HttpInspectorSpec {
  readonly method?: string | undefined;
  readonly url?: string | undefined;
  readonly status?: number | undefined;
  readonly durationMs?: number | undefined;
  readonly headers?: Readonly<Record<string, string>> | undefined;
  readonly body: unknown;
}

const MAX_DIFF_LINES = 800;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeParseJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Parses and validates a `zv-audio` JSON payload at the renderer boundary. */
export function parseAudioEmbedPayload(raw: string): AudioEmbedSpec | null {
  const record = safeParseJsonObject(raw);
  if (!record) return null;

  const src = typeof record.src === 'string' && record.src.trim() ? record.src.trim() : undefined;
  const title = typeof record.title === 'string' && record.title.trim() ? record.title.trim() : undefined;
  const durationSec =
    typeof record.durationSec === 'number' && Number.isFinite(record.durationSec) && record.durationSec > 0
      ? record.durationSec
      : undefined;

  const peaks = Array.isArray(record.peaks)
    ? record.peaks
        .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
        .slice(0, 64)
        .map((n) => Math.max(8, Math.min(100, Math.round(n))))
    : undefined;

  const transcript: AudioTranscriptCue[] = [];
  if (Array.isArray(record.transcript)) {
    for (const item of record.transcript.slice(0, 200)) {
      if (!isRecord(item) || typeof item.text !== 'string' || !item.text.trim()) continue;
      const startSec =
        typeof item.startSec === 'number' && Number.isFinite(item.startSec) && item.startSec >= 0
          ? item.startSec
          : 0;
      const endSec =
        typeof item.endSec === 'number' && Number.isFinite(item.endSec) && item.endSec >= startSec
          ? item.endSec
          : undefined;
      transcript.push({
        startSec,
        endSec,
        speaker: typeof item.speaker === 'string' && item.speaker.trim() ? item.speaker.trim() : undefined,
        text: item.text.trim(),
      });
    }
  }

  if (!src && transcript.length === 0) return null;

  return {
    title,
    src,
    durationSec,
    peaks: peaks && peaks.length > 0 ? peaks : undefined,
    transcript: transcript.length > 0 ? transcript : undefined,
  };
}

/** Parses a `zv-table` JSON payload (`{ title?, headers, rows }`). */
export function parseTableEmbedPayload(raw: string): InteractiveTableSpec | null {
  const record = safeParseJsonObject(raw);
  if (!record || !Array.isArray(record.headers) || !Array.isArray(record.rows)) return null;

  const headers = record.headers.map((h) => String(h ?? '').trim()).filter((h) => h.length > 0);
  if (headers.length === 0) return null;

  const rows: string[][] = [];
  for (const rawRow of record.rows.slice(0, 500)) {
    if (!Array.isArray(rawRow)) continue;
    const normalized = headers.map((_, idx) => String(rawRow[idx] ?? ''));
    rows.push(normalized);
  }

  return {
    title: typeof record.title === 'string' && record.title.trim() ? record.title.trim() : undefined,
    headers,
    rows,
  };
}

/** Compares two table cell strings numerically when both represent numbers, else locale-aware. */
export function compareTableCells(left: string, right: string): number {
  const numPattern = /^[$€£R\s+-]*(\d[\d,.]*)(%?)$/;
  const leftMatch = numPattern.exec(left.trim());
  const rightMatch = numPattern.exec(right.trim());
  if (leftMatch && rightMatch) {
    const leftVal = Number(leftMatch[1]!.replace(/,/g, ''));
    const rightVal = Number(rightMatch[1]!.replace(/,/g, ''));
    if (Number.isFinite(leftVal) && Number.isFinite(rightVal)) {
      return leftVal - rightVal;
    }
  }
  return left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
}

/** Serializes table headers and rows into RFC-4180 compliant CSV. */
export function serializeTableToCsv(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const escapeCell = (cell: string): string => {
    if (/[",\n\r]/.test(cell)) {
      return `"${cell.replace(/"/g, '""')}"`;
    }
    return cell;
  };
  const headerLine = headers.map(escapeCell).join(',');
  const bodyLines = rows.map((row) => headers.map((_, idx) => escapeCell(row[idx] ?? '')).join(','));
  return [headerLine, ...bodyLines].join('\n');
}

/** Serializes table headers and rows into a clean GFM Markdown pipe table. */
export function serializeTableToMarkdown(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const escapeCell = (cell: string): string =>
    cell.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
  const headerLine = `| ${headers.map(escapeCell).join(' | ')} |`;
  const separatorLine = `| ${headers.map(() => '---').join(' | ')} |`;
  const bodyLines = rows.map(
    (row) => `| ${headers.map((_, idx) => escapeCell(row[idx] ?? '')).join(' | ')} |`,
  );
  return [headerLine, separatorLine, ...bodyLines].join('\n');
}

export interface TableChartIntentInput {
  readonly title?: string | undefined;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

/** Builds a structured, language-neutral prompt asking the agent to visualize a table as an interactive chart. */
export function buildVisualizeTablePrompt(spec: TableChartIntentInput): string {
  const markdownTable = serializeTableToMarkdown(spec.headers, spec.rows.slice(0, 40));
  const heading = spec.title?.trim() ? ` (${spec.title.trim()})` : '';
  return `Visualize this table${heading} as a clean interactive chart widget:\n\n${markdownTable}`;
}

/** Parses standard unified diffs or headerless +/- code diffs into discrete actionable hunks. */
export function parseUnifiedDiff(raw: string): ParsedDiffDocument | null {
  const allLines = raw.split(/\r?\n/).slice(0, MAX_DIFF_LINES);
  const files: string[] = [];
  const hunks: DiffHunk[] = [];

  let currentFile = 'patch';
  let currentHeader = '';
  let currentLines: DiffLine[] = [];
  let oldCursor = 1;
  let newCursor = 1;
  let addedInHunk = 0;
  let removedInHunk = 0;

  const flushHunk = () => {
    if (currentLines.length === 0) return;
    hunks.push({
      id: `hunk-${hunks.length + 1}`,
      header: currentHeader || `@@ -${oldCursor},1 +${newCursor},1 @@`,
      filePath: currentFile,
      addedCount: addedInHunk,
      removedCount: removedInHunk,
      lines: currentLines,
    });
    currentLines = [];
    addedInHunk = 0;
    removedInHunk = 0;
  };

  for (const line of allLines) {
    if (line.startsWith('diff --git ')) {
      flushHunk();
      const parts = line.split(' ');
      const candidate = parts[3]?.replace(/^b\//, '') ?? parts[2]?.replace(/^a\//, '');
      if (candidate) {
        currentFile = candidate;
        if (!files.includes(candidate)) files.push(candidate);
      }
      continue;
    }
    if (line.startsWith('--- ')) continue;
    if (line.startsWith('+++ ')) {
      const nextFile = line.slice(4).trim().replace(/^b\//, '');
      if (nextFile && nextFile !== '/dev/null') {
        currentFile = nextFile;
        if (!files.includes(nextFile)) files.push(nextFile);
      }
      continue;
    }
    const hunkMatch = /^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@(.*)$/.exec(line);
    if (hunkMatch) {
      flushHunk();
      oldCursor = Number(hunkMatch[1]);
      newCursor = Number(hunkMatch[2]);
      currentHeader = line;
      continue;
    }
    if (line.startsWith('+')) {
      currentLines.push({ kind: 'add', oldLine: null, newLine: newCursor++, text: line.slice(1) });
      addedInHunk += 1;
      continue;
    }
    if (line.startsWith('-')) {
      currentLines.push({ kind: 'remove', oldLine: oldCursor++, newLine: null, text: line.slice(1) });
      removedInHunk += 1;
      continue;
    }
    if (line.startsWith(' ') || currentLines.length > 0) {
      const text = line.startsWith(' ') ? line.slice(1) : line;
      currentLines.push({ kind: 'context', oldLine: oldCursor++, newLine: newCursor++, text });
    }
  }

  flushHunk();

  const totalAdded = hunks.reduce((sum, h) => sum + h.addedCount, 0);
  const totalRemoved = hunks.reduce((sum, h) => sum + h.removedCount, 0);
  if (hunks.length === 0 || (totalAdded === 0 && totalRemoved === 0)) {
    return null;
  }

  return {
    files: files.length > 0 ? files : [currentFile],
    totalAdded,
    totalRemoved,
    hunks,
  };
}

/** Parses `zv-http` or `zv-json-inspector` payloads into a structured inspector spec. */
export function parseHttpInspectorPayload(raw: string): HttpInspectorSpec | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (isRecord(parsed) && ('body' in parsed || 'status' in parsed || 'headers' in parsed)) {
      const headers: Record<string, string> = {};
      if (isRecord(parsed.headers)) {
        for (const [k, v] of Object.entries(parsed.headers)) {
          headers[k] = String(v ?? '');
        }
      }
      return {
        method: typeof parsed.method === 'string' ? parsed.method.toUpperCase() : undefined,
        url: typeof parsed.url === 'string' ? parsed.url : undefined,
        status: typeof parsed.status === 'number' && Number.isFinite(parsed.status) ? parsed.status : undefined,
        durationMs:
          typeof parsed.durationMs === 'number' && Number.isFinite(parsed.durationMs)
            ? parsed.durationMs
            : undefined,
        headers: Object.keys(headers).length > 0 ? headers : undefined,
        body: 'body' in parsed ? parsed.body : parsed,
      };
    }
    return { body: parsed };
  } catch {
    return null;
  }
}

export interface TimelineEventSpec {
  readonly time?: string | undefined;
  readonly title: string;
  readonly description?: string | undefined;
}

export interface TimelineEmbedSpec {
  readonly title?: string | undefined;
  readonly events: readonly TimelineEventSpec[];
}

/** Parses a `zv-timeline` JSON payload (`{ title?, events: [{time?, title, description?}] }`). */
export function parseTimelineEmbedPayload(raw: string): TimelineEmbedSpec | null {
  const record = safeParseJsonObject(raw);
  if (!record || !Array.isArray(record.events)) return null;
  const events: TimelineEventSpec[] = [];
  for (const item of record.events.slice(0, 200)) {
    if (!isRecord(item) || typeof item.title !== 'string' || !item.title.trim()) continue;
    events.push({
      time: typeof item.time === 'string' && item.time.trim() ? item.time.trim() : undefined,
      title: item.title.trim(),
      description: typeof item.description === 'string' && item.description.trim() ? item.description.trim() : undefined,
    });
  }
  if (events.length === 0) return null;
  return {
    title: typeof record.title === 'string' && record.title.trim() ? record.title.trim() : undefined,
    events,
  };
}

/** Structured outcome an embed produces; hosts persist it through their widget channel. */
export interface EmbedOutcome {
  readonly kind: string;
  readonly summary: string;
  readonly data: Record<string, unknown>;
}

export interface SheetEmbedSpec {
  readonly title?: string | undefined;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
  /** Column indexes the operator may edit. */
  readonly editableColumns: readonly number[];
  /** Column indexes whose numeric cells get a live sum footer. */
  readonly sumColumns: readonly number[];
}

/** Parses a `zv-sheet` JSON payload (`{ title?, columns, rows, editableColumns?, sumColumns? }`). */
export function parseSheetEmbedPayload(raw: string): SheetEmbedSpec | null {
  const record = safeParseJsonObject(raw);
  if (!record || !Array.isArray(record.columns) || !Array.isArray(record.rows)) return null;
  const columns = record.columns.map((h) => String(h ?? '').trim()).filter((h) => h.length > 0).slice(0, 12);
  if (columns.length === 0) return null;
  const rows: string[][] = [];
  for (const rawRow of record.rows.slice(0, 200)) {
    if (!Array.isArray(rawRow)) continue;
    rows.push(columns.map((_, idx) => String(rawRow[idx] ?? '')));
  }
  const readIndexes = (value: unknown): number[] => {
    if (!Array.isArray(value)) return [];
    return value
      .filter((entry): entry is number => typeof entry === 'number' && Number.isFinite(entry))
      .map((entry) => Math.trunc(entry))
      .filter((idx) => idx >= 0 && idx < columns.length);
  };
  return {
    title: typeof record.title === 'string' && record.title.trim() ? record.title.trim() : undefined,
    columns,
    rows,
    editableColumns: readIndexes(record.editableColumns),
    sumColumns: readIndexes(record.sumColumns),
  };
}

/** Builds the prompt sent when the operator submits edited sheet values. */
export function buildSheetValuesPrompt(spec: SheetEmbedSpec, rows: readonly (readonly string[])[]): string {
  const markdownTable = serializeTableToMarkdown(spec.columns, rows.slice(0, 40));
  const heading = spec.title?.trim() ? `${spec.title.trim()} — edited values` : 'Edited sheet values';
  return `${heading}:\n\n${markdownTable}`;
}

export interface MapMarkerSpec {
  readonly id: string;
  readonly label: string;
  readonly description?: string | undefined;
  readonly lat: number;
  readonly lng: number;
}

export interface MapEmbedSpec {
  readonly title?: string | undefined;
  readonly region?: string | undefined;
  readonly markers: readonly MapMarkerSpec[];
}

function parseCoordinate(value: unknown, min: number, max: number): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : null;
}

/** Parses a `zv-map` JSON payload (`{ title?, region?, markers: [{label, lat, lng, description?}] }`). */
export function parseMapEmbedPayload(raw: string): MapEmbedSpec | null {
  const record = safeParseJsonObject(raw);
  if (!record || !Array.isArray(record.markers)) return null;
  const markers: MapMarkerSpec[] = [];
  for (const [index, item] of record.markers.slice(0, 100).entries()) {
    if (!isRecord(item)) continue;
    const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim() : null;
    const lat = parseCoordinate(item.lat, -90, 90);
    const lng = parseCoordinate(item.lng, -180, 180);
    if (!label || lat === null || lng === null) continue;
    markers.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `marker-${index + 1}`,
      label,
      description: typeof item.description === 'string' && item.description.trim() ? item.description.trim() : undefined,
      lat,
      lng,
    });
  }
  if (markers.length === 0) return null;
  return {
    title: typeof record.title === 'string' && record.title.trim() ? record.title.trim() : undefined,
    region: typeof record.region === 'string' && record.region.trim() ? record.region.trim() : undefined,
    markers,
  };
}

/** Canonical OpenStreetMap link for a marker (the honest fallback when no tiles render). */
export function buildMapMarkerUrl(marker: MapMarkerSpec): string {
  return `https://www.openstreetmap.org/?mlat=${marker.lat}&mlon=${marker.lng}#map=15/${marker.lat}/${marker.lng}`;
}
