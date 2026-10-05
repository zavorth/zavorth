import { ZavorthLocalizationService } from '../../../src/services/localization/ZavorthLocalizationService.js';
import {
  CURATED_LOCALES,
  SUPPORTED_LOCALES,
  type LocalizationCatalog,
} from '../../../src/services/localization/localeContracts.js';
import { BUILTIN_CATALOGS } from '../../../src/services/localization/catalogs/index.js';

describe('ZavorthLocalizationService', () => {
  // Progressive-coverage namespaces ship English canonical copy plus selected
  // translations and cascade to English for the remaining locales.
  const PROGRESSIVE_CATALOG_SECTIONS = new Set(['legacy', 'pluginTips', 'approval', 'gateway', 'bot']);

  it('should resolve a defined catalog for every registry locale', () => {
    const service = new ZavorthLocalizationService({ locale: 'en' });
    expect(SUPPORTED_LOCALES.length).toBe(37); // unified registry union across all surfaces

    // Registry locales beyond the product pair are best-effort (plan rule:
    // partial coverage never breaks resolution), so only definedness holds.
    for (const locale of SUPPORTED_LOCALES) {
      expect(service.getCatalog(locale)).toBeDefined();
    }
  });

  it('should keep full per-key coverage for the product locales', () => {
    const service = new ZavorthLocalizationService({ locale: 'en' });
    const enCatalog = service.getCatalog('en');
    const catalogKeys = Object.keys(enCatalog).filter(
      (section) => !PROGRESSIVE_CATALOG_SECTIONS.has(section),
    ) as Array<keyof LocalizationCatalog>;

    const assertStringLeafParity = (locale: string, english: unknown, translated: unknown, path: string): void => {
      if (typeof english === 'string') {
        if (typeof translated !== 'string' || translated.length === 0) {
          throw new Error(`product locale '${locale}' is missing string coverage at ${path}`);
        }
        return;
      }
      if (english && typeof english === 'object') {
        const source = english as Record<string, unknown>;
        const target = (translated ?? {}) as Record<string, unknown>;
        for (const [key, value] of Object.entries(source)) {
          assertStringLeafParity(locale, value, target[key], `${path}.${key}`);
        }
      }
    };

    for (const locale of CURATED_LOCALES) {
      const catalog = service.getCatalog(locale);
      expect(catalog).toBeDefined();

      for (const section of catalogKeys) {
        expect(catalog[section]).toBeDefined();
        assertStringLeafParity(locale, enCatalog[section], catalog[section], String(section));
      }
    }
  });

  it('serves approval copy from every locale, translated where the catalog provides one', () => {
    const service = new ZavorthLocalizationService({ locale: 'en' });
    expect(service.t('approval.receipt.approved')).toBe('Approved {ref} ({choice}).');
    expect(service.t('approval.receipt.approved', {}, 'de')).toBe('{ref} genehmigt ({choice}).');
    expect(service.t('approval.receipt.denied', {}, 'pt')).toBe('Aprovação {ref} negada.');
  });

  it('should resolve translations via dotted keyPath and interpolate parameters', () => {
    const service = new ZavorthLocalizationService({ locale: 'pt' });

    expect(service.t('common.save')).toBe('Salvar');
    expect(service.t('app.title')).toBe('Zavorth Desktop');
    expect(service.t('mnemos.title')).toBe('Memória Persistente Mnemos');
    expect(service.t('kanban.autoRepairLane')).toBe('Auto-Reparo');

    // Test parameter interpolation
    service.registerDynamicCatalog('custom', {
      ...BUILTIN_CATALOGS.en,
      common: {
        ...BUILTIN_CATALOGS.en.common,
        status: 'Status: {val} of {total}',
      },
    });
    expect(service.t('common.status', { val: '5', total: '10' }, 'custom')).toBe('Status: 5 of 10');
  });

  it('should correctly identify RTL locales', () => {
    const service = new ZavorthLocalizationService();

    expect(service.isRtl('ar')).toBe(true);
    expect(service.isRtl('he')).toBe(true);
    expect(service.isRtl('en')).toBe(false);
    expect(service.isRtl('pt')).toBe(false);
    expect(service.isRtl('ja')).toBe(false);
  });

  it('should normalize locale tags from system environments', () => {
    const service = new ZavorthLocalizationService();

    expect(service.normalizeLocaleTag('pt_BR.UTF-8')).toBe('pt');
    expect(service.normalizeLocaleTag('es-ES')).toBe('es');
    expect(service.normalizeLocaleTag('zh-TW')).toBe('zh-hant');
    expect(service.normalizeLocaleTag('ja-JP')).toBe('ja');
    expect(service.normalizeLocaleTag('de_DE')).toBe('de');
    expect(service.normalizeLocaleTag('unknown-tag')).toBeNull();
  });

  it('should provide available locales list with native endonyms', () => {
    const service = new ZavorthLocalizationService();
    const available = service.getAvailableLocales();

    expect(available.length).toBeGreaterThanOrEqual(37);
    const jaEntry = available.find((item) => item.code === 'ja');
    expect(jaEntry?.name).toBe('日本語');

    const ptEntry = available.find((item) => item.code === 'pt');
    expect(ptEntry?.name).toBe('Português');

    const arEntry = available.find((item) => item.code === 'ar');
    expect(arEntry?.name).toBe('العربية');
    expect(arEntry?.isRtl).toBe(true);
  });
});
