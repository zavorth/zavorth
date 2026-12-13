/**
 * Boundary primitives for Prism widget reports.
 *
 * A report arrives from the model as untrusted JSON. These helpers are the
 * only place that decides whether a value is present and well formed; the
 * renderers receive typed data and never repair it with invented values.
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asTrimmedString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function unwrapArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && Object.keys(value).length === 1 && 'item' in value) {
    const inner = value.item;
    return Array.isArray(inner) ? inner : [inner];
  }
  return [];
}

export function asStringArray(value: unknown): string[] {
  return unwrapArray(value).filter((item): item is string => typeof item === 'string');
}

export function asRecordArray(value: unknown): Record<string, unknown>[] {
  return unwrapArray(value).filter(isRecord);
}

export function asNumberArray(value: unknown): number[] {
  return unwrapArray(value).filter((item): item is number => typeof item === 'number' && Number.isFinite(item));
}
