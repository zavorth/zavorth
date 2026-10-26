import type { LocalizationCatalog } from '../../services/localization/localeContracts.js';
import { en } from './en.js';

type OverlayNode = Record<string, unknown>;

function isPlainObject(value: unknown): value is OverlayNode {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function overlayNode(base: unknown, overlay: unknown): unknown {
  if (typeof overlay === 'string') {
    return overlay;
  }
  if (!isPlainObject(overlay) || !isPlainObject(base)) {
    return overlay !== undefined ? overlay : base;
  }
  const merged: OverlayNode = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    merged[key] = key in base ? overlayNode(base[key], value) : value;
  }
  return merged;
}

/**
 * Builds a builtin catalog by laying generated translations over the English
 * source. Non-string leaves (formatters, enums) inherit from English, and any
 * string the generator degraded back to English simply stays absent from the
 * overlay so the English source keeps serving it.
 */
export function overlayOnEnglish(overlay: OverlayNode): LocalizationCatalog {
  return overlayNode(en, overlay) as LocalizationCatalog;
}

/** Collects the string leaves whose value differs from the English source. */
export function collectOverlayLeaves(catalog: LocalizationCatalog): OverlayNode {
  const overlay: OverlayNode = {};
  const walk = (base: unknown, candidate: unknown, target: OverlayNode): void => {
    for (const [key, value] of Object.entries((candidate ?? {}) as OverlayNode)) {
      const baseValue = (base as OverlayNode | undefined)?.[key];
      if (typeof value === 'string') {
        if (value !== baseValue) {
          target[key] = value;
        }
        continue;
      }
      if (!isPlainObject(value)) {
        continue;
      }
      const nested: OverlayNode = {};
      walk(baseValue, value, nested);
      if (Object.keys(nested).length > 0) {
        target[key] = nested;
      }
    }
  };
  walk(en, catalog, overlay);
  return overlay;
}
