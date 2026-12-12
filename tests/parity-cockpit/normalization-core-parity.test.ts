/**
 * Cockpit parity evidence (ADR-058 Fase 3): normalization-core.
 *
 * The canonical package at packages/normalization-core is the successor of
 * apps/zavorth-cockpit/packages/normalization-core (byte-identical sources at
 * audit time). These pins cover the coercion helpers cockpit consumers
 * relied on through the public subpath exports.
 */
import { describe, expect, it } from '@jest/globals';
import { parseBoolean } from '@zavorth/normalization-core/boolean-coercion';
import {
  normalizeBoundedOptionalString,
  normalizeNullableString,
  normalizeOptionalString,
} from '@zavorth/normalization-core/string-coerce';

describe('normalization-core parity (cockpit successor)', () => {
  it('parses boolean tokens case-insensitively and rejects junk', () => {
    expect(parseBoolean(true)).toBe(true);
    expect(parseBoolean(false)).toBe(false);
    expect(parseBoolean(' TRUE ')).toBe(true);
    expect(parseBoolean('False')).toBe(false);
    expect(parseBoolean('yes')).toBeUndefined();
    expect(parseBoolean(42)).toBeUndefined();
    expect(parseBoolean(undefined)).toBeUndefined();
  });

  it('normalizes nullable and optional strings by trimming blanks to absent', () => {
    expect(normalizeNullableString('  value  ')).toBe('value');
    expect(normalizeNullableString('   ')).toBeNull();
    expect(normalizeNullableString(7)).toBeNull();
    expect(normalizeOptionalString('  value  ')).toBe('value');
    expect(normalizeOptionalString('   ')).toBeUndefined();
  });

  it('bounds optional strings and rejects invalid limits', () => {
    expect(normalizeBoundedOptionalString('abc', 3)).toBe('abc');
    expect(normalizeBoundedOptionalString('abcd', 3)).toBeUndefined();
    expect(normalizeBoundedOptionalString('abc', 0)).toBeUndefined();
    expect(normalizeBoundedOptionalString('abc', 1.5)).toBeUndefined();
  });
});
