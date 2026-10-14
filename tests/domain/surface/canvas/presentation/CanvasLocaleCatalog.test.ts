/**
 * CanvasLocaleCatalog tests — Marco G9.4: locale strings resolved per
 * language code with English fallback, covering pt-BR, en, fr, de, es.
 */

import { describe, expect, it } from '@jest/globals';
import { CANVAS_LOCALE_CATALOG, resolveCanvasLocaleFromCatalog } from '../../../../../src/domain/surface/canvas/presentation/canvasLocaleCatalog.js';
import type { CanvasLocaleStrings } from '../../../../../src/domain/surface/canvas/presentation/localeStrings.js';

describe('CanvasLocaleCatalog - per-language resolution', () => {
  it('resolves pt-BR with Portuguese strings', () => {
    const locale = resolveCanvasLocaleFromCatalog('pt-BR');
    expect(locale.regenerate).toBe('Re-gerar');
    expect(locale.generate).toBe('Gerar');
    expect(locale.emptyState).toContain('Nenhum canvas');
  });

  it('resolves en with English strings', () => {
    const locale = resolveCanvasLocaleFromCatalog('en');
    expect(locale.regenerate).toBe('Regenerate');
    expect(locale.generate).toBe('Generate');
  });

  it('resolves fr with French strings', () => {
    const locale = resolveCanvasLocaleFromCatalog('fr');
    expect(locale.regenerate).toBe('Regenerer');
    expect(locale.integritySalvaged(3)).toContain('3');
  });

  it('resolves de with German strings', () => {
    const locale = resolveCanvasLocaleFromCatalog('de');
    expect(locale.regenerate).toBe('Neu generieren');
  });

  it('resolves es with Spanish strings', () => {
    const locale = resolveCanvasLocaleFromCatalog('es');
    expect(locale.regenerate).toBe('Regenerar');
  });

  it('falls back to English for unknown language codes', () => {
    const locale = resolveCanvasLocaleFromCatalog('xx-UNKNOWN');
    expect(locale.regenerate).toBe('Regenerate');
    expect(locale.generate).toBe('Generate');
  });

  it('provides all required CanvasLocaleStrings keys for every language', () => {
    const requiredKeys: (keyof CanvasLocaleStrings)[] = [
      'regenerate', 'generate', 'promptPlaceholder', 'emptyState',
      'integrityIntact', 'integritySalvaged', 'generating', 'generationError',
    ];
    for (const [lang, strings] of Object.entries(CANVAS_LOCALE_CATALOG)) {
      for (const key of requiredKeys) {
        expect(strings[key]).toBeDefined();
      }
    }
  });
});

describe('CanvasLocaleCatalog - headless preview UX keys', () => {
  const headlessPreviewKeys: (keyof CanvasLocaleStrings)[] = [
    'previewFailureTitle',
    'previewFailureSubtitle',
    'fixErrorAction',
    'fixingErrorState',
    'showConsoleAction',
    'hideConsoleAction',
    'clearConsoleAction',
    'egressBlockedNotice',
    'compilingState',
    'transformingState',
    'previewUnsupportedState',
    'consoleTitle',
    'consoleEmptyState',
    'dismissErrorAction',
    'syncStateSaved',
    'syncStateSyncing',
  ];

  it('resolves all headless preview keys as non-empty strings for every locale', () => {
    for (const [lang, strings] of Object.entries(CANVAS_LOCALE_CATALOG)) {
      for (const key of headlessPreviewKeys) {
        const value = strings[key];
        expect(typeof value).toBe('string');
        expect(value.length).toBeGreaterThan(0);
      }
    }
  });

  it('falls back to English for unknown languages and still yields the headless preview keys', () => {
    const locale = resolveCanvasLocaleFromCatalog('zz-UNKNOWN');
    expect(locale.previewFailureTitle).toBe('Preview failed to run');
    expect(locale.fixErrorAction).toBe('Fix error');
    expect(locale.dismissErrorAction).toBe('Dismiss');
    for (const key of headlessPreviewKeys) {
      const value = locale[key];
      expect(typeof value).toBe('string');
      expect(value.length).toBeGreaterThan(0);
    }
  });

  it('keeps exact key-shape parity between every locale and the en entry', () => {
    const enKeyShape = Object.keys(CANVAS_LOCALE_CATALOG['en']).sort().join(',');
    for (const [lang, strings] of Object.entries(CANVAS_LOCALE_CATALOG)) {
      expect(Object.keys(strings).sort().join(',')).toBe(enKeyShape);
    }
  });
});

describe('CanvasLocaleCatalog - workspace surface keys (EN-first sanitize pass)', () => {
  const workspaceSurfaceKeys: (keyof CanvasLocaleStrings)[] = [
    'modeEntitiesLabel',
    'modeDocumentLabel',
    'gatewayOfflineCanvasTitle',
    'gatewayOfflineCanvasCardTitle',
    'gatewayOfflineCanvasBody',
    'unknownErrorState',
  ];

  it('resolves all workspace surface keys as non-empty strings for every locale', () => {
    for (const [lang, strings] of Object.entries(CANVAS_LOCALE_CATALOG)) {
      for (const key of workspaceSurfaceKeys) {
        const value = strings[key];
        expect(typeof value).toBe('string');
        expect(value.length).toBeGreaterThan(0);
      }
    }
  });

  it('resolves the pt-BR workspace surface values exactly as specified', () => {
    const locale = resolveCanvasLocaleFromCatalog('pt-BR');
    expect(locale.modeEntitiesLabel).toBe('Entidades');
    expect(locale.modeDocumentLabel).toBe('Documento');
    expect(locale.gatewayOfflineCanvasTitle).toBe('Canvas local (gateway offline)');
    expect(locale.gatewayOfflineCanvasCardTitle).toBe('Aguardando gateway');
    expect(locale.gatewayOfflineCanvasBody).toContain('gateway de geração');
    expect(locale.unknownErrorState).toBe('Erro desconhecido.');
  });

  it('resolves the English baseline values for the workspace surface keys', () => {
    const locale = resolveCanvasLocaleFromCatalog('en');
    expect(locale.modeEntitiesLabel).toBe('Entities');
    expect(locale.modeDocumentLabel).toBe('Document');
    expect(locale.gatewayOfflineCanvasTitle).toBe('Local canvas (gateway offline)');
    expect(locale.gatewayOfflineCanvasCardTitle).toBe('Waiting for gateway');
    expect(locale.gatewayOfflineCanvasBody).toContain('generation gateway');
    expect(locale.unknownErrorState).toBe('Unknown error.');
  });
});
