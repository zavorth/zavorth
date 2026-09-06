/**
 * Safe structural access helpers for dynamic metadata records.
 *
 * Task metadata and similar dynamic payloads are typed as
 * Record<string, unknown> at the contract boundary. These helpers give
 * callers a typed, null-safe read surface instead of casting to any.
 */

export type UnknownRecord = Record<string, unknown>;

/** Returns the value as a record when it is a non-null object, else null. */
export function asRecordLike(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as UnknownRecord
    : null;
}

/** Reads a nested record field, returning null for anything missing or non-object. */
export function readRecord(value: unknown, key: string): UnknownRecord | null {
  const holder = asRecordLike(value);
  return holder ? asRecordLike(holder[key]) : null;
}

/** Reads a nested string field with a fallback, coercing primitives safely. */
export function readString(value: unknown, key: string, fallback = ''): string {
  const holder = asRecordLike(value);
  const raw = holder ? holder[key] : undefined;
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
  return fallback;
}

/** Reads a nested list field, returning an empty array for anything non-list. */
export function readList(value: unknown, key: string): unknown[] {
  const holder = asRecordLike(value);
  const raw = holder ? holder[key] : undefined;
  return Array.isArray(raw) ? raw : [];
}
