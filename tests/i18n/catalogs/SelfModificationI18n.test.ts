import fs from 'fs';
import path from 'path';
import { legacy_en } from '../../../src/i18n/catalogs/legacy/en.js';
import { legacy_pt } from '../../../src/i18n/catalogs/legacy/pt.js';
import { tService } from '../../../src/i18n/services.js';
import { getI18nService } from '../../../src/i18n/ZavorthI18nService.js';

/**
 * Exact set of `tService('selfmod.*')` keys called by the selfmod command
 * supports. Derived from a static grep of:
 * - src/services/selfmod-command/SelfModificationApplySupport.ts
 * - src/services/selfmod-command/SelfModificationPreviewSupport.ts
 * The test below re-derives the set from those files so a newly introduced
 * call site without a catalog entry fails here instead of leaking a raw key.
 */
const SELFMOD_I18N_KEYS: Array<{ key: string; vars?: Record<string, string> }> = [
  { key: 'selfmod.apply.apply_failed_rollback', vars: { path: 'src/sample.ts' } },
  { key: 'selfmod.apply.change_id_not_found' },
  { key: 'selfmod.apply.change_id_other_user' },
  { key: 'selfmod.apply.changeset_applied', vars: { count: '3' } },
  { key: 'selfmod.apply.changeset_failed' },
  { key: 'selfmod.apply.file_changed', vars: { path: 'src/sample.ts' } },
  { key: 'selfmod.apply.rollback_completed', vars: { count: '3' } },
  { key: 'selfmod.apply.rollback_interrupted', vars: { path: 'src/sample.ts', reason: 'disk unavailable' } },
  { key: 'selfmod.apply.validation_failed_again', vars: { path: 'src/sample.ts' } },
  { key: 'selfmod.preview.build_failed', vars: { reason: 'type error' } },
  { key: 'selfmod.preview.change_blocked', vars: { path: 'src/sample.ts', reason: 'core path policy' } },
  { key: 'selfmod.preview.changeset_validation_failed', vars: { path: 'src/sample.ts' } },
  { key: 'selfmod.preview.deep_validation_blocked', vars: { path: 'src/sample.ts' } },
  { key: 'selfmod.preview.inform_goal' },
  { key: 'selfmod.preview.no_safe_files' },
];

const SELFMOD_CALL_SITE_FILES = [
  'src/domain/governance/infrastructure/self-modification/SelfModificationApplySupport.ts',
  'src/domain/governance/infrastructure/self-modification/SelfModificationPreviewSupport.ts',
];

function extractUsedSelfmodKeys(): string[] {
  const keys = new Set<string>();
  for (const relativePath of SELFMOD_CALL_SITE_FILES) {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', '..', relativePath), 'utf8');
    for (const match of source.matchAll(/tService\('(selfmod\.[a-z0-9_.]+)'/g)) {
      keys.add(match[1]);
    }
  }
  return [...keys].sort();
}

type CatalogLike = Record<string, unknown> | undefined;

function resolveCatalogTemplate(catalog: CatalogLike, dottedKey: string): unknown {
  const services = (catalog as Record<string, unknown>)?.services as CatalogLike;
  return dottedKey
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined,
      services,
    );
}

function extractPlaceholders(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

describe('SelfModification i18n closure', () => {
  afterEach(() => {
    getI18nService().setLocale('en');
  });

  it('covers every selfmod key used by the call sites (no raw-key leaks into user summaries)', () => {
    const usedKeys = extractUsedSelfmodKeys();
    const listedKeys = SELFMOD_I18N_KEYS.map((entry) => entry.key).sort();

    expect(usedKeys).toEqual(listedKeys);
  });

  it.each([
    ['en', legacy_en],
    ['pt', legacy_pt],
  ])('defines a non-empty template (not the raw key) for every used selfmod key in the %s catalog', (_locale, catalog) => {
    for (const { key } of SELFMOD_I18N_KEYS) {
      const template = resolveCatalogTemplate(catalog as CatalogLike, key);

      expect(typeof template).toBe('string');
      const value = template as string;
      expect(value.trim().length).toBeGreaterThan(0);
      expect(value).not.toBe(key);
      expect(value).not.toBe(`services.${key}`);
    }
  });

  it('keeps interpolation placeholders identical between the en and pt catalogs', () => {
    for (const { key } of SELFMOD_I18N_KEYS) {
      const enTemplate = resolveCatalogTemplate(legacy_en as CatalogLike, key) as string;
      const ptTemplate = resolveCatalogTemplate(legacy_pt as CatalogLike, key) as string;

      expect(extractPlaceholders(ptTemplate)).toEqual(extractPlaceholders(enTemplate));
    }
  });

  it.each(SELFMOD_I18N_KEYS)('resolves %s through tService in en and pt with interpolation', ({ key, vars }) => {
    // English (default service locale)
    const english = tService(key, vars);
    expect(english).not.toBe(key);
    expect(english).not.toBe(`services.${key}`);
    for (const [name, value] of Object.entries(vars || {})) {
      expect(english).toContain(value);
    }

    // Portuguese
    getI18nService().setLocale('pt');
    const portuguese = tService(key, vars);
    expect(portuguese).not.toBe(key);
    expect(portuguese).not.toBe(`services.${key}`);
    for (const [name, value] of Object.entries(vars || {})) {
      expect(portuguese).toContain(value);
    }

    // Interpolation must actually replace placeholders in both locales.
    if (vars && Object.keys(vars).length > 0) {
      const rawPlaceholders = extractPlaceholders(
        resolveCatalogTemplate(legacy_en as CatalogLike, key) as string,
      );
      for (const placeholder of rawPlaceholders) {
        if (vars[placeholder] !== undefined) {
          expect(english).not.toContain(`{${placeholder}}`);
          expect(portuguese).not.toContain(`{${placeholder}}`);
        }
      }
    }
  });
});
