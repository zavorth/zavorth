/**
 * useCanvasDynamicLocale tests — D4: dynamic locale resolution for the
 * canvas surface family.
 *
 * Test strategy: the jest environment is 'node' (no DOM) and hook effects
 * never run under renderToStaticMarkup — so the pure resolution pieces
 * (static catalog skip-list, tag normalization, route-source mapping,
 * payload structural guard) are unit-tested directly, and the hook's
 * synchronous initial shape (static immediate fallback — the fail-closed
 * behavior) is probed via the repo's static render helper. Nothing
 * touches the network: the resolve-locale fetch lives exclusively in the
 * effect, which does not execute during SSR probes.
 */

import { describe, expect, it } from '@jest/globals';
import { createElement } from 'react';
import { renderStatic } from '../domain/surface/canvas/presentation/renderHelper.js';
import {
  useCanvasDynamicLocale,
  normalizeCanvasLocaleTag,
  shouldResolveDynamically,
  mapResolvedLocaleSource,
  isCanvasLocaleStringsLike,
  type UseCanvasDynamicLocaleResult,
} from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/useCanvasDynamicLocale.js';
import {
  CANVAS_LOCALE_CATALOG,
  resolveCanvasLocaleFromCatalog,
} from '../../src/domain/surface/canvas/presentation/canvasLocaleCatalog.js';

describe('shouldResolveDynamically — static catalog skip-list (no network)', () => {
  it('never hits the network for locales inside the static catalog', () => {
    expect(shouldResolveDynamically('en')).toBe(false);
    expect(shouldResolveDynamically('pt-BR')).toBe(false);
    expect(shouldResolveDynamically('fr')).toBe(false);
    expect(shouldResolveDynamically('de')).toBe(false);
    expect(shouldResolveDynamically('es')).toBe(false);
  });

  it('resolves unknown locales dynamically through the route', () => {
    expect(shouldResolveDynamically('tr')).toBe(true);
    expect(shouldResolveDynamically('ja-JP')).toBe(true);
    expect(shouldResolveDynamically('zh-CN')).toBe(true);
  });

  it('applies the check on the normalized tag (case and region tolerant)', () => {
    expect(shouldResolveDynamically('pt-br')).toBe(false);
    expect(shouldResolveDynamically('PT-BR')).toBe(false);
    expect(shouldResolveDynamically(' EN ')).toBe(false);
    expect(shouldResolveDynamically('TR')).toBe(true);
  });
});

describe('normalizeCanvasLocaleTag', () => {
  it('lowercases the language and uppercases the region', () => {
    expect(normalizeCanvasLocaleTag('pt-br')).toBe('pt-BR');
    expect(normalizeCanvasLocaleTag('TR')).toBe('tr');
    expect(normalizeCanvasLocaleTag(' ja-JP ')).toBe('ja-JP');
    expect(normalizeCanvasLocaleTag('EN')).toBe('en');
  });

  it('is idempotent for canonical tags and trims whitespace', () => {
    expect(normalizeCanvasLocaleTag('pt-BR')).toBe('pt-BR');
    expect(normalizeCanvasLocaleTag('  en  ')).toBe('en');
  });
});

describe('mapResolvedLocaleSource — route source narrowing', () => {
  it('maps every route source onto the hook provenance union', () => {
    expect(mapResolvedLocaleSource('catalog')).toBe('catalog');
    expect(mapResolvedLocaleSource('cache')).toBe('memory');
    expect(mapResolvedLocaleSource('disk')).toBe('disk');
    expect(mapResolvedLocaleSource('translated')).toBe('translated');
    expect(mapResolvedLocaleSource('fallback')).toBe('fallback');
  });

  it('reports unexpected sources as fallback (fail-closed)', () => {
    expect(mapResolvedLocaleSource(undefined)).toBe('fallback');
    expect(mapResolvedLocaleSource('garbage')).toBe('fallback');
    expect(mapResolvedLocaleSource(42)).toBe('fallback');
  });
});

describe('isCanvasLocaleStringsLike — payload structural guard', () => {
  it('accepts every static catalog bundle', () => {
    for (const [tag, strings] of Object.entries(CANVAS_LOCALE_CATALOG)) {
      expect(isCanvasLocaleStringsLike(strings)).toBe(true);
      expect(isCanvasLocaleStringsLike(resolveCanvasLocaleFromCatalog(tag))).toBe(true);
    }
  });

  it('rejects malformed payloads so they can never replace valid strings', () => {
    expect(isCanvasLocaleStringsLike(null)).toBe(false);
    expect(isCanvasLocaleStringsLike('generate')).toBe(false);
    expect(isCanvasLocaleStringsLike({ generate: 'Generate' })).toBe(false);
    expect(
      isCanvasLocaleStringsLike({
        generate: 'Generate',
        regenerate: 'Regenerate',
        promptPlaceholder: '...',
        // modeDocumentLabel missing
      }),
    ).toBe(false);
  });

  it('accepts wire payloads without the integritySalvaged formatter (JSON cannot transport functions)', () => {
    expect(
      isCanvasLocaleStringsLike({
        generate: 'Generate',
        regenerate: 'Regenerate',
        promptPlaceholder: 'Describe the panel you want to generate...',
        modeDocumentLabel: 'Document',
        // integritySalvaged is rebound client-side by the hook after acceptance
      }),
    ).toBe(true);
  });
});

describe('static immediate fallback — fail-closed, never null', () => {
  it('resolves unknown tags onto the English catalog bundle', () => {
    const unknown = resolveCanvasLocaleFromCatalog('tr');
    expect(unknown).toBe(CANVAS_LOCALE_CATALOG['en']);
    expect(typeof unknown.generate).toBe('string');
  });
});

describe('useCanvasDynamicLocale — initial shape (SSR probe, effects never run)', () => {
  function probeHook(localeTag: string | undefined): UseCanvasDynamicLocaleResult {
    let captured: UseCanvasDynamicLocaleResult | null = null;
    function Probe(): null {
      captured = useCanvasDynamicLocale(localeTag);
      return null;
    }
    renderStatic(createElement(Probe));
    return captured as UseCanvasDynamicLocaleResult;
  }

  it('serves static catalog locales synchronously with source catalog', () => {
    const result = probeHook('pt-BR');
    expect(result.strings).toBe(CANVAS_LOCALE_CATALOG['pt-BR']);
    expect(result.source).toBe('catalog');
  });

  it('defaults to pt-BR when no locale is provided', () => {
    const result = probeHook(undefined);
    expect(result.strings).toBe(CANVAS_LOCALE_CATALOG['pt-BR']);
    expect(result.source).toBe('catalog');
  });

  it('falls closed onto the English bundle for out-of-catalog locales before the effect resolves', () => {
    const result = probeHook('tr');
    expect(result.strings).toBe(CANVAS_LOCALE_CATALOG['en']);
    expect(result.source).toBe('fallback');
  });

  it('normalizes the incoming tag before the catalog lookup', () => {
    const result = probeHook('pt-br');
    expect(result.strings).toBe(CANVAS_LOCALE_CATALOG['pt-BR']);
    expect(result.source).toBe('catalog');
  });
});
