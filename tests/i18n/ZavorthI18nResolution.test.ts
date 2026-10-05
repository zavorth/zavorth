/**
 * Resolution-order contract for the ZavorthI18nService facade.
 *
 * Chain (language first, English belts last):
 *   legacy[locale] → overlay[locale] → legacy[en] → overlay[en]
 *
 * Overlay catalogs are injected through the localization service's existing
 * dynamic-catalog registration (`registerDynamicCatalog`) — the same
 * mechanism `createLegacyAwareLocalizationService` uses to compose migrated
 * legacy data. Each test patches a fresh service instance, so no global
 * catalog state leaks between tests; the singleton-based tService test
 * restores its patch in a finally block.
 */
import { ZavorthI18nService, getI18nService } from '../../src/i18n/ZavorthI18nService.js';
import { tService } from '../../src/i18n/services.js';
import type { ZavorthLocalizationService } from '../../src/services/localization/ZavorthLocalizationService.js';
import type { LocalizationCatalog } from '../../src/services/localization/localeContracts.js';
import { en } from '../../src/services/localization/catalogs/en.js';

const LEGACY_EN_CARDS_TITLE = 'Approval needed: {subject}';
const LEGACY_PT_CARDS_TITLE = 'Aprovação necessária: {subject}';
const LEGACY_PT_SELFMOD_APPLIED = 'Changeset aplicado em {count} arquivo(s).';
const OVERLAY_DE_CARDS_TITLE = 'Genehmigung erforderlich: {subject}';
const OVERLAY_DE_SELFMOD_APPLIED = 'Änderungssatz auf {count} Datei(en) angewendet.';
const SENTINEL_CARDS_TITLE = 'overlay-sentinel-must-not-win';

/**
 * Register a locale catalog whose services overlay carries `title`, and
 * return the catalog that was registered before the patch so callers can
 * restore it.
 */
function patchCardsTitle(
  service: ZavorthLocalizationService,
  locale: string,
  title: string,
): LocalizationCatalog {
  const original = service.getCatalog(locale);
  service.registerDynamicCatalog(locale, {
    ...original,
    services: {
      ...original.services,
      cards: {
        ...original.services?.cards,
        title,
      },
    },
  });
  return original;
}

/** A registered catalog that owns every English section except `services`. */
function catalogWithoutServices(): LocalizationCatalog {
  const catalog: LocalizationCatalog = { ...en };
  delete catalog.services;
  return catalog;
}

describe('ZavorthI18nResolution', () => {
  it('prefers the locale overlay over the English legacy belt', () => {
    const svc = new ZavorthI18nService({ locale: 'de-DE' });
    const localization = svc.getLocalizationService();
    const original = patchCardsTitle(localization, 'de', OVERLAY_DE_CARDS_TITLE);
    try {
      expect(svc.t('services.cards.title')).toBe(OVERLAY_DE_CARDS_TITLE);
      expect(svc.has('services.cards.title')).toBe(true);
    } finally {
      localization.registerDynamicCatalog('de', original);
    }
  });

  it('prefers the locale legacy section over the locale overlay', () => {
    const svc = new ZavorthI18nService({ locale: 'pt-BR' });
    const localization = svc.getLocalizationService();
    const original = patchCardsTitle(localization, 'pt', SENTINEL_CARDS_TITLE);
    try {
      expect(svc.t('services.cards.title')).toBe(LEGACY_PT_CARDS_TITLE);
      expect(svc.t('services.selfmod.apply.changeset_applied')).toBe(LEGACY_PT_SELFMOD_APPLIED);
    } finally {
      localization.registerDynamicCatalog('pt', original);
    }
  });

  it('serves the real legacy translations for curated locales without patches', () => {
    const svc = new ZavorthI18nService();
    expect(svc.t('services.cards.title', { locale: 'pt-BR' })).toBe(LEGACY_PT_CARDS_TITLE);
    expect(svc.t('services.cards.title', { locale: 'en-US' })).toBe(LEGACY_EN_CARDS_TITLE);
  });

  it('falls back to the English legacy section when the locale owns no copy', () => {
    const svc = new ZavorthI18nService({ locale: 'xx' });
    svc.getLocalizationService().registerDynamicCatalog('xx', catalogWithoutServices());
    expect(svc.t('services.cards.title')).toBe(LEGACY_EN_CARDS_TITLE);
    expect(svc.has('services.cards.title')).toBe(true);
  });

  it('terminates the chain on the English catalog', () => {
    const svc = new ZavorthI18nService();
    // 'klingon' owns no catalog at all: the legacy English section serves the
    // migrated keys, and the builtin English catalog closes the chain for
    // keys the legacy data never carried.
    expect(svc.t('services.cards.title', { locale: 'klingon' })).toBe(LEGACY_EN_CARDS_TITLE);
    expect(svc.t('app.title', { locale: 'klingon' })).toBe('Zavorth Desktop');
  });

  it('serves the shared English copy while locale overlays await translation', () => {
    const svc = new ZavorthI18nService();
    // The nl overlay omits cards.item — its natural translation coincides with
    // English — so the shared English copy serves the request.
    expect(svc.t('services.cards.item', { locale: 'nl-NL' })).toBe('Item #{ordinal} · {subject}');
    // Generated overlays now carry the selfmod prose, so de-DE resolves
    // through the German overlay instead of the shared English copy.
    expect(svc.t('services.selfmod.apply.changeset_applied', { locale: 'de-DE' })).toBe(
      OVERLAY_DE_SELFMOD_APPLIED,
    );
  });

  it('keeps has() consistent with the resolution chain', () => {
    const svc = new ZavorthI18nService({ locale: 'de-DE' });
    expect(svc.has('services.cards.title')).toBe(true);
    expect(svc.has('services.cards.nonexistent')).toBe(false);
    expect(svc.has('services.selfmod.preview.inform_goal')).toBe(true);
  });

  it('returns the key when the whole chain misses', () => {
    const svc = new ZavorthI18nService();
    expect(svc.t('services.cards.nonexistent')).toBe('services.cards.nonexistent');
    expect(svc.t('services.cards.nonexistent', { fallback: 'Default Text' })).toBe('Default Text');
  });

  it('serves the locale overlay through the service-layer helper', () => {
    // tService resolves through the module-wide i18n singleton, so the patch
    // targets that instance and is restored in the finally block.
    const i18n = getI18nService();
    const localization = i18n.getLocalizationService();
    const original = patchCardsTitle(localization, 'de', OVERLAY_DE_CARDS_TITLE);
    i18n.setLocale('de-DE');
    try {
      expect(tService('cards.title', { subject: 'Deploy' })).toBe('Genehmigung erforderlich: Deploy');
    } finally {
      i18n.setLocale('en');
      localization.registerDynamicCatalog('de', original);
    }
  });
});
