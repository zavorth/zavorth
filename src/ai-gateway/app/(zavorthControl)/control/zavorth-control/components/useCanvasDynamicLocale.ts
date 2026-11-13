'use client';

/**
 * useCanvasDynamicLocale — D4 dynamic locale resolution for the canvas
 * surface family (workspace mode pills, gateway-offline fallback canvas,
 * studio workspace).
 *
 * Resolution order:
 * 1. IMMEDIATE static fallback: `resolveCanvasLocaleFromCatalog` on the
 *    normalized requested tag (fail-closed — an unknown tag resolves to
 *    the English catalog entry, so strings are NEVER null);
 * 2. effect-driven dynamic resolution: locales OUTSIDE the static catalog
 *    (anything beyond en/pt/fr/de/es) POST the governed
 *    'resolve-locale' workspace action and swap in the returned bundle
 *    when the route answers ok. Any failure keeps the static bundle.
 *
 * The tag is normalized (lowercased language, uppercased region) before
 * both the catalog lookup and the route call, so a regional tag and its
 * uppercase spelling behave like the language they name. The in-flight
 * fetch is aborted on tag change or unmount, stale results for an older tag
 * are discarded, and the hook never throws.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  resolveCanvasLocaleFromCatalog,
} from '../../../../../../domain/surface/canvas/presentation/canvasLocaleCatalog.js';
import type { CanvasLocaleStrings } from '../../../../../../domain/surface/canvas/presentation/localeStrings.js';

/** Locales served entirely by the static catalog — never touch the network. */
const STATIC_CATALOG_LOCALES: ReadonlySet<string> = new Set(['en', 'pt', 'fr', 'de', 'es']);

/** Source provenance of the currently served strings. */
export type CanvasDynamicLocaleSource = 'catalog' | 'memory' | 'disk' | 'translated' | 'fallback' | 'loading';

export interface UseCanvasDynamicLocaleResult {
  strings: CanvasLocaleStrings;
  source: CanvasDynamicLocaleSource;
}

/** Normalizes a BCP-47-ish tag: the language is lowercased, the region uppercased. */
export function normalizeCanvasLocaleTag(tag: string): string {
  const trimmed = tag.trim();
  if (trimmed.length === 0) return trimmed;
  const separatorIndex = trimmed.indexOf('-');
  if (separatorIndex === -1) return trimmed.toLowerCase();
  const language = trimmed.slice(0, separatorIndex).toLowerCase();
  const region = trimmed.slice(separatorIndex + 1).toUpperCase();
  return `${language}-${region}`;
}

/**
 * Pure skip-list check: returns true when the (normalized) tag is NOT
 * covered by the static catalog and therefore needs dynamic resolution
 * through the route. The canonical tags resolve statically with zero
 * network traffic, and so does a regional tag of the same language: the
 * catalogue is keyed by the language, and a region does not change it.
 */
export function shouldResolveDynamically(tag: string): boolean {
  const normalized = normalizeCanvasLocaleTag(tag);
  if (STATIC_CATALOG_LOCALES.has(normalized)) {
    return false;
  }
  const language = normalized.split('-')[0]?.toLowerCase() ?? '';
  return !STATIC_CATALOG_LOCALES.has(language);
}

/**
 * Maps the route-reported source ('catalog' | 'cache' | 'translated' |
 * 'fallback') onto the hook's provenance union: the in-process cache tier
 * reports 'memory' and a disk-backed tier reports 'disk'; anything
 * unexpected is reported as 'fallback'.
 */
export function mapResolvedLocaleSource(raw: unknown): CanvasDynamicLocaleSource {
  if (raw === 'catalog') return 'catalog';
  if (raw === 'cache') return 'memory';
  if (raw === 'disk') return 'disk';
  if (raw === 'translated') return 'translated';
  return 'fallback';
}

/**
 * Light structural guard so a malformed route payload can never replace
 * valid strings (fail-closed): a bundle must carry the representative
 * string keys. The integritySalvaged formatter is deliberately NOT part
 * of the wire contract (JSON cannot transport functions) — the hook
 * rebinds it client-side from the static catalog after acceptance.
 */
export function isCanvasLocaleStringsLike(value: unknown): value is CanvasLocaleStrings {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.generate === 'string' &&
    typeof record.regenerate === 'string' &&
    typeof record.promptPlaceholder === 'string' &&
    typeof record.modeDocumentLabel === 'string'
  );
}

type DynamicLocaleResolution =
  | { phase: 'idle'; tag: string | null }
  | { phase: 'loading'; tag: string }
  | { phase: 'resolved'; tag: string; strings: CanvasLocaleStrings; source: CanvasDynamicLocaleSource }
  | { phase: 'failed'; tag: string };

export function useCanvasDynamicLocale(localeTag: string | undefined): UseCanvasDynamicLocaleResult {
  const requestedTag = normalizeCanvasLocaleTag(localeTag || 'pt');
  const inStaticCatalog = !shouldResolveDynamically(requestedTag);

  // Static immediate fallback — synchronous, fail-closed, never null.
  const staticStrings = useMemo(
    () => resolveCanvasLocaleFromCatalog(requestedTag),
    [requestedTag],
  );

  const [resolution, setResolution] = useState<DynamicLocaleResolution>({ phase: 'idle', tag: null });

  useEffect(() => {
    // Locales inside the static catalog never hit the network.
    if (inStaticCatalog) return undefined;
    let cancelled = false;
    const controller = new AbortController();
    setResolution({ phase: 'loading', tag: requestedTag });
    void (async () => {
      try {
        const response = await fetch('/api/locale/resolve', {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionLocale: requestedTag }),
          signal: controller.signal,
        });
        const payload = (await response.json()) as {
          ok?: boolean;
          result?: { locale?: string; strings?: unknown; source?: unknown };
        };
        if (cancelled) return;
        if (payload.ok === true && isCanvasLocaleStringsLike(payload.result?.strings)) {
          const wireStrings = payload.result.strings;
          // JSON cannot transport functions: rebind the integritySalvaged
          // formatter client-side from the static EN catalog (consistent with
          // the service-side rebinding design).
          const strings: CanvasLocaleStrings = {
            ...wireStrings,
            integritySalvaged: resolveCanvasLocaleFromCatalog('en').integritySalvaged,
          };
          setResolution({
            phase: 'resolved',
            tag: requestedTag,
            strings,
            source: mapResolvedLocaleSource(payload.result?.source),
          });
        } else {
          setResolution({ phase: 'failed', tag: requestedTag });
        }
      } catch {
        // Never throw: keep the static catalog fallback.
        if (cancelled) return;
        setResolution({ phase: 'failed', tag: requestedTag });
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [requestedTag, inStaticCatalog]);

  // Stale results for a previous tag are ignored (tag changed mid-flight).
  const applicable = resolution.tag === requestedTag ? resolution : null;

  const strings: CanvasLocaleStrings =
    applicable && applicable.phase === 'resolved' ? applicable.strings : staticStrings;

  const source: CanvasDynamicLocaleSource =
    applicable && applicable.phase === 'resolved'
      ? applicable.source
      : applicable && applicable.phase === 'loading'
        ? 'loading'
        : inStaticCatalog
          ? 'catalog'
          : 'fallback';

  return { strings, source };
}
