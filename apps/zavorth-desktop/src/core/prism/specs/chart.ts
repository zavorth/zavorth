import { asFiniteNumber, asStringArray, isRecord } from './primitives';

/** One point of a chart series. */
export interface ChartDatum {
  readonly label: string;
  readonly value: number;
}

/**
 * Reads the series of a chart widget.
 *
 * The report may carry the series under `data`, `series`, `bars` or `points`.
 * A chart without a finite series has no points; it does not receive a
 * decorative series, because a decorative series is indistinguishable from
 * data the model actually measured.
 */
export function parseChartData(report: Record<string, unknown>): ChartDatum[] {
  const candidates = report.data ?? report.series ?? report.bars ?? report.points;
  if (!Array.isArray(candidates)) return [];

  const labels = asStringArray(report.labels);
  const points: ChartDatum[] = [];

  for (let index = 0; index < candidates.length; index += 1) {
    const entry = candidates[index];
    if (typeof entry === 'number' && Number.isFinite(entry)) {
      points.push({ label: labels[index] ?? String(index + 1), value: entry });
      continue;
    }
    if (!isRecord(entry)) continue;

    const value = asFiniteNumber(entry.value);
    if (value === undefined) continue;

    const label =
      (typeof entry.label === 'string' && entry.label.trim()) ||
      (typeof entry.name === 'string' && entry.name.trim()) ||
      labels[index] ||
      String(index + 1);
    points.push({ label, value });
  }
  return points;
}

export type ChartMode = 'bar' | 'line';

/** Reads the initial chart mode from the report, defaulting to bars. */
export function parseChartMode(report: Record<string, unknown>): ChartMode {
  const candidate = report.chartType ?? report.type;
  return candidate === 'line' || candidate === 'area' ? 'line' : 'bar';
}
