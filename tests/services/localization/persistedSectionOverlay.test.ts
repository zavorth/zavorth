import { describe, expect, it } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { ZavorthLocalizationService } from '../../../src/services/localization/ZavorthLocalizationService.js';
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
    const source = { modelRuntime: { title: 'Model Runtime Diagnostics', route: 'Route:' } };
    const translated = {
      modelRuntime: { title: 'Diagnóstico do runtime de modelos', route: 'Rota:' },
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
    const source = { modelRuntime: { title: 'Model Runtime Diagnostics', route: 'Route:' } };
    const translated = {
      modelRuntime: { title: 'Título traduzido', route: 'Rota:' },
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

  it('points at the locale storage the pipeline writes to', () => {
    expect(localeSectionStorageDir()).toContain(path.join('.zavorth', 'locales'));
  });
});
