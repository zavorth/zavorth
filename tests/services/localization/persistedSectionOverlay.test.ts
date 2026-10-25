import { describe, expect, it } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { ZavorthLocalizationService } from '../../../src/services/localization/ZavorthLocalizationService.js';
import { legacy_en as legacyEn } from '../../../src/services/localization/catalogs/legacy/en.js';
import {
  applyPersistedSectionOverlay,
  localeSectionStorageDir,
} from '../../../src/services/localization/persistedSectionOverlay.js';
import {
  encodePersistedSection,
  flattenSectionLeaves,
} from '../../../src/services/localization/TranslationSectionStore.js';

/**
 * The translation pipeline persists a translated section per locale; the
 * runtime reads the curated catalogs. The overlay is the bridge: curated copy
 * wins, the persisted translation fills the gaps.
 */
describe('persisted section overlay', () => {
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-i18n-overlay-'));

  afterAll(() => {
    fs.rmSync(storageDir, { recursive: true, force: true });
  });

  it('layers a persisted translation over a locale that has no curated copy', () => {
    // The stored translation must match the current English source, otherwise
    // the pipeline would re-translate it and the overlay leaves it alone.
    const source = legacyEn.diagnostics as never;
    const translated = {
      ...(source as Record<string, unknown>),
      modelRuntime: {
        ...((source as Record<string, Record<string, unknown>>).modelRuntime),
        title: 'Diagnóstico do runtime de modelos',
        route: 'Rota:',
      },
    };
    fs.writeFileSync(
      path.join(storageDir, 'pt-x.legacy.diagnostics.json'),
      encodePersistedSection(translated, flattenSectionLeaves(source)),
      'utf8',
    );

    const service = new ZavorthLocalizationService();
    const applied = applyPersistedSectionOverlay(service, 'pt-x', { storageDir });

    expect(applied).toBe(1);
    expect(service.resolveInLocale('legacy.diagnostics.modelRuntime.title', 'pt-x'))
      .toBe('Diagnóstico do runtime de modelos');
  });

  it('keeps the curated leaf when the locale already has one', () => {
    const source = legacyEn.diagnostics as never;
    const translated = {
      ...(source as Record<string, unknown>),
      modelRuntime: {
        ...((source as Record<string, Record<string, unknown>>).modelRuntime),
        title: 'Título traduzido',
        route: 'Rota:',
      },
    };
    fs.writeFileSync(
      path.join(storageDir, 'pt-y.legacy.diagnostics.json'),
      encodePersistedSection(translated, flattenSectionLeaves(source)),
      'utf8',
    );

    const service = new ZavorthLocalizationService();
    service.registerDynamicCatalog('pt-y', {
      ...(service.getCatalog('en') as never),
      legacy: { diagnostics: { modelRuntime: { title: 'Título curado' } } },
    } as never);

    applyPersistedSectionOverlay(service, 'pt-y', { storageDir });

    expect(service.resolveInLocale('legacy.diagnostics.modelRuntime.title', 'pt-y'))
      .toBe('Título curado');
    expect(service.resolveInLocale('legacy.diagnostics.modelRuntime.route', 'pt-y'))
      .toBe('Rota:');
  });

  it('ignores locales without a persisted section', () => {
    const service = new ZavorthLocalizationService();
    const applied = applyPersistedSectionOverlay(service, 'zz', { storageDir });
    expect(applied).toBe(0);
  });

  it('skips a persisted section whose source copy changed', () => {
    const source = { modelRuntime: { title: 'Model Runtime Diagnostics' } };
    const translated = { modelRuntime: { title: 'Título traduzido' } };
    fs.writeFileSync(
      path.join(storageDir, 'pt-stale.legacy.diagnostics.json'),
      encodePersistedSection(translated, flattenSectionLeaves(source)),
      'utf8',
    );

    const service = new ZavorthLocalizationService();
    // The English source of the section no longer matches the stored fingerprints.
    const applied = applyPersistedSectionOverlay(service, 'pt-stale', { storageDir });

    expect(applied).toBe(0);
    expect(service.resolveInLocale('legacy.diagnostics.modelRuntime.title', 'pt-stale'))
      .toBeNull();
  });

  it('ignores the flat string batch, which is not a section tree', () => {
    fs.writeFileSync(
      path.join(storageDir, 'pt-flat.strings.json'),
      JSON.stringify({ 'greeting': 'Olá' }),
      'utf8',
    );

    const service = new ZavorthLocalizationService();
    const applied = applyPersistedSectionOverlay(service, 'pt-flat', { storageDir });

    expect(applied).toBe(0);
    expect(service.resolveInLocale('strings.greeting', 'pt-flat')).toBeNull();
  });

  it('points at the locale storage the pipeline writes to', () => {
    expect(localeSectionStorageDir()).toContain(path.join('.zavorth', 'locales'));
  });
});
