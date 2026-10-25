/**
 * CanvasDynamicLocaleService tests — dynamic locale resolution order:
 * static catalog -> memory LRU -> disk JSON cache -> port translation ->
 * EN fallback. Never-throws semantics, LRU eviction, disk round-trips
 * (with the integritySalvaged function marker), BCP-47 tag normalization
 * and sync peek semantics are covered against in-memory fake ports.
 */

import { describe, expect, it } from '@jest/globals';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CanvasDynamicLocaleService,
  normalizeCanvasLocaleTag,
} from '../../../../../src/domain/surface/canvas/application/services/CanvasDynamicLocaleService.js';
import type {
  CanvasLocaleTranslationRequest,
  CanvasLocaleTranslationResult,
  ICanvasLocaleTranslationPort,
} from '../../../../../src/domain/surface/canvas/application/services/CanvasDynamicLocaleService.js';
import { resolveCanvasLocaleFromCatalog } from '../../../../../src/domain/surface/canvas/presentation/canvasLocaleCatalog.js';
import type { CanvasLocaleStrings } from '../../../../../src/domain/surface/canvas/presentation/localeStrings.js';

const EN = resolveCanvasLocaleFromCatalog('en');

/** Fake translation port recording every call. */
class StubTranslationPort implements ICanvasLocaleTranslationPort {
  public calls = 0;

  public constructor(
    private readonly responder: (
      request: CanvasLocaleTranslationRequest,
    ) => CanvasLocaleTranslationResult = () => ({ status: 'error', message: 'no translation configured' }),
  ) {}

  public async translate(request: CanvasLocaleTranslationRequest): Promise<CanvasLocaleTranslationResult> {
    this.calls += 1;
    return this.responder(request);
  }
}

/** Responds with a full valid translation: every requested entry suffixed with the target locale. */
function translateAllEntries(request: CanvasLocaleTranslationRequest): CanvasLocaleTranslationResult {
  const translations: Record<string, string> = {};
  for (const entry of request.entries) {
    translations[entry.key] = `${entry.value} [${request.targetLocale}]`;
  }
  return { status: 'ready', translations };
}

function createTranslatingPort(): StubTranslationPort {
  return new StubTranslationPort(translateAllEntries);
}

/** String-valued pairs of a locale bundle (the integritySalvaged function is skipped). */
function stringEntries(strings: CanvasLocaleStrings): Array<[string, string]> {
  return Object.entries(strings).flatMap(([key, value]) =>
    typeof value === 'string' ? ([[key, value]] as Array<[string, string]>) : [],
  );
}

describe('CanvasDynamicLocaleService — static catalog resolution', () => {
  it("resolves 'pt-BR' from the catalog without consulting the port", async () => {
    const port = createTranslatingPort();
    const service = new CanvasDynamicLocaleService({ translationPort: port });

    const result = await service.resolve('pt-BR');

    expect(result.source).toBe('catalog');
    expect(result.strings).toEqual(resolveCanvasLocaleFromCatalog('pt-BR'));
    expect(port.calls).toBe(0);
  });

  it("normalizes the tag before the catalog lookup ('PT-br' hits the catalog)", async () => {
    const service = new CanvasDynamicLocaleService({ translationPort: createTranslatingPort() });

    const result = await service.resolve('PT-br');

    expect(result.source).toBe('catalog');
  });
});

describe('CanvasDynamicLocaleService — translation path', () => {
  it('resolves an unknown locale through the port with source translated', async () => {
    const port = new StubTranslationPort((request) => {
      // The service must send every translatable EN entry and never the function key.
      const keys = request.entries.map((entry) => entry.key);
      expect(keys).toContain('regenerate');
      expect(keys).not.toContain('integritySalvaged');
      return translateAllEntries(request);
    });
    const service = new CanvasDynamicLocaleService({ translationPort: port });

    const result = await service.resolve('ja-JP');

    expect(result.source).toBe('translated');
    expect(result.strings.regenerate).not.toBe(EN.regenerate);
    expect(result.strings.regenerate).toContain('[ja-JP]');

    const enStrings = new Map(stringEntries(EN));
    for (const [key, value] of stringEntries(result.strings)) {
      expect(value.length).toBeGreaterThan(0);
      expect(value.endsWith('[ja-JP]')).toBe(true);
      expect(value).not.toBe(enStrings.get(key));
    }
  });

  it('serves the second resolve of the same locale from memory', async () => {
    const port = createTranslatingPort();
    const service = new CanvasDynamicLocaleService({ translationPort: port });

    const first = await service.resolve('ja-JP');
    const second = await service.resolve('ja-JP');

    expect(first.source).toBe('translated');
    expect(second.source).toBe('memory');
    expect(second.strings).toEqual(first.strings);
    expect(port.calls).toBe(1);
  });

  it('evicts the least-recently-used locale beyond maxMemoryEntries', async () => {
    const port = createTranslatingPort();
    const service = new CanvasDynamicLocaleService({ translationPort: port, maxMemoryEntries: 2 });

    await service.resolve('ja-JP'); // LRU: [ja-JP]
    await service.resolve('ko-KR'); // LRU: [ja-JP, ko-KR]
    await service.resolve('zh-CN'); // evicts ja-JP -> [ko-KR, zh-CN]

    const reResolved = await service.resolve('ja-JP'); // memory miss -> port again
    expect(reResolved.source).toBe('translated');
    expect(port.calls).toBe(4);

    const stillCached = await service.resolve('zh-CN');
    expect(stillCached.source).toBe('memory');
  });

  it('restores a translated locale from the disk cache across service instances', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'canvas-dynamic-locale-'));
    try {
      const first = new CanvasDynamicLocaleService({
        translationPort: createTranslatingPort(),
        cacheDir: dir,
      });
      const firstResult = await first.resolve('ja-JP');
      expect(firstResult.source).toBe('translated');

      const failing = new StubTranslationPort(() => ({ status: 'error', message: 'no translation' }));
      const second = new CanvasDynamicLocaleService({ translationPort: failing, cacheDir: dir });
      const secondResult = await second.resolve('ja-JP');

      expect(secondResult.source).toBe('disk');
      expect(secondResult.strings).toEqual(firstResult.strings);
      expect(typeof secondResult.strings.integritySalvaged).toBe('function');
      expect(failing.calls).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('falls back to EN when the port resolves an error outcome or throws', async () => {
    const errorPort = new StubTranslationPort(() => ({ status: 'error', message: 'engine offline' }));
    const service = new CanvasDynamicLocaleService({ translationPort: errorPort });
    const viaError = await service.resolve('ja-JP');
    expect(viaError.source).toBe('fallback');
    expect(viaError.strings).toEqual(EN);
    expect(errorPort.calls).toBe(1);

    const throwingPort = new StubTranslationPort(() => {
      throw new Error('transport down');
    });
    const throwingService = new CanvasDynamicLocaleService({ translationPort: throwingPort });
    const viaThrow = await throwingService.resolve('ja-JP');
    expect(viaThrow.source).toBe('fallback');
    expect(viaThrow.strings).toEqual(EN);
  });

  it('falls back to EN when the translation is partial (missing key)', async () => {
    const partialPort = new StubTranslationPort((request) => {
      const translations = translateAllEntries(request).translations ?? {};
      delete translations.regenerate;
      return { status: 'ready', translations };
    });
    const service = new CanvasDynamicLocaleService({ translationPort: partialPort });

    const result = await service.resolve('ja-JP');

    expect(result.source).toBe('fallback');
    expect(result.strings).toEqual(EN);
  });
});

describe('normalizeCanvasLocaleTag', () => {
  it('canonicalizes BCP-47 tags (language lowercase, region uppercase, script as-is)', () => {
    expect(normalizeCanvasLocaleTag('PT-br')).toBe('pt-BR');
    expect(normalizeCanvasLocaleTag('TR')).toBe('tr');
    expect(normalizeCanvasLocaleTag('  en-US  ')).toBe('en-US');
    expect(normalizeCanvasLocaleTag('zh-Hans-CN')).toBe('zh-Hans-CN');
    expect(normalizeCanvasLocaleTag('es-419')).toBe('es-419');
    expect(normalizeCanvasLocaleTag('de-')).toBe('de');
    expect(normalizeCanvasLocaleTag('en--US')).toBe('en-US');
    expect(normalizeCanvasLocaleTag('')).toBe('');
    expect(normalizeCanvasLocaleTag('   ')).toBe('');
  });
});

describe('CanvasDynamicLocaleService — peek, clearCache and integrity', () => {
  it('peek is a cache-only sync lookup: null before resolve, strings after', async () => {
    const service = new CanvasDynamicLocaleService({ translationPort: createTranslatingPort() });

    expect(service.peek('ja-JP')).toBeNull();

    const resolved = await service.resolve('ja-JP');
    const peeked = service.peek('ja-JP');

    expect(peeked).not.toBeNull();
    expect(peeked).toEqual(resolved.strings);
  });

  it('clearCache empties the memory cache so the next resolve re-translates', async () => {
    const port = createTranslatingPort();
    const service = new CanvasDynamicLocaleService({ translationPort: port });

    await service.resolve('ja-JP');
    service.clearCache();

    expect(service.peek('ja-JP')).toBeNull();
    const again = await service.resolve('ja-JP');
    expect(again.source).toBe('translated');
    expect(port.calls).toBe(2);
  });

  it('keeps integritySalvaged a function in every resolved locale', async () => {
    const translating = new CanvasDynamicLocaleService({ translationPort: createTranslatingPort() });
    const failing = new CanvasDynamicLocaleService({
      translationPort: new StubTranslationPort(() => ({ status: 'error', message: 'offline' })),
    });

    const catalog = await translating.resolve('pt-BR');
    const translated = await translating.resolve('ja-JP');
    const fallback = await failing.resolve('xx-YY');

    for (const outcome of [catalog, translated, fallback]) {
      expect(typeof outcome.strings.integritySalvaged).toBe('function');
    }
    // Catalog locales keep the catalog-provided function...
    expect(catalog.strings.integritySalvaged).toBe(resolveCanvasLocaleFromCatalog('pt-BR').integritySalvaged);
    // ...while service-produced locales rebind the EN canonical function.
    for (const outcome of [translated, fallback]) {
      expect(outcome.strings.integritySalvaged).toBe(EN.integritySalvaged);
      expect(outcome.strings.integritySalvaged(3)).toBe(EN.integritySalvaged(3));
    }
  });
});
