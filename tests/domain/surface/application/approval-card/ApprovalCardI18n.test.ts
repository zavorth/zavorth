import fs from 'fs';
import path from 'path';
import { legacy_en } from '../../../../../src/i18n/catalogs/legacy/en.js';
import { legacy_pt } from '../../../../../src/i18n/catalogs/legacy/pt.js';
import { tService } from '../../../../../src/i18n/services.js';
import { getI18nService } from '../../../../../src/i18n/ZavorthI18nService.js';
import { ApprovalCardEngine } from '../../../../../src/domain/surface/application/approval-card/index.js';

/**
 * Exact set of `cards.*` engine keys the approval-card motor can translate.
 * Derived from the engine's built-in English texts (the safety belt) so a
 * newly introduced key without a catalog entry fails here instead of leaking
 * a raw key into rendered cards. Phase C2 closure: deterministic en/pt in the
 * legacy catalogs; every other locale keeps the English fallback by design.
 */
const CARD_I18N_KEYS: Array<{ key: string; vars?: Record<string, string> }> = [
  { key: 'cards.title', vars: { subject: 'selfmod/apply' } },
  { key: 'cards.queueTitle', vars: { count: '2' } },
  { key: 'cards.item', vars: { ordinal: '2', subject: 'selfmod/apply' } },
  { key: 'cards.ref', vars: { shortId: '01234567' } },
  { key: 'cards.useButtons', vars: { approve: '/approve 1', reject: '/reject 1' } },
  { key: 'cards.noButtons' },
  { key: 'cards.listPending' },
  { key: 'cards.actions.approve.once' },
  { key: 'cards.actions.approve.session' },
  { key: 'cards.actions.approve.workspace' },
  { key: 'cards.actions.approve.persistent' },
  { key: 'cards.actions.reject' },
];

const ENGINE_SOURCE_PATH = 'src/domain/surface/application/approval-card/ApprovalCardEngine.ts';

/** Re-derive the engine's cards.* keys from its source so drift fails here. */
function extractEngineCardKeys(): string[] {
  const source = fs.readFileSync(
    path.join(__dirname, '..', '..', '..', '..', '..', ENGINE_SOURCE_PATH),
    'utf8',
  );
  const keys = new Set<string>();
  for (const match of source.matchAll(/'(cards\.[a-zA-Z0-9.]+)'/g)) {
    keys.add(match[1]);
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

function catalogTemplate(catalog: CatalogLike, key: string): string {
  const template = resolveCatalogTemplate(catalog, key);
  if (typeof template !== 'string') {
    throw new Error(`catalog template for ${key} is missing or not a string`);
  }
  return template;
}

function extractPlaceholders(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

function interpolateTemplate(template: string, vars?: Record<string, string>): string {
  return Object.entries(vars ?? {}).reduce(
    (text, [name, value]) => text.split(`{${name}}`).join(String(value)),
    template,
  );
}

describe('ApprovalCard i18n closure (cards.*)', () => {
  afterEach(() => {
    getI18nService().setLocale('en');
  });

  it('covers every cards key the engine can translate (no raw-key leaks into rendered cards)', () => {
    const usedKeys = extractEngineCardKeys();
    const listedKeys = CARD_I18N_KEYS.map((entry) => entry.key).sort();

    expect(usedKeys).toEqual(listedKeys);
  });

  it.each([
    ['en', legacy_en],
    ['pt', legacy_pt],
  ])('defines a non-empty template (not the raw key) for every engine cards key in the %s catalog', (_locale, catalog) => {
    for (const { key } of CARD_I18N_KEYS) {
      const template = resolveCatalogTemplate(catalog as CatalogLike, key);

      expect(typeof template).toBe('string');
      const value = template as string;
      expect(value.trim().length).toBeGreaterThan(0);
      expect(value).not.toBe(key);
      expect(value).not.toBe(`services.${key}`);
    }
  });

  it('keeps interpolation placeholders identical between the en and pt catalogs', () => {
    for (const { key } of CARD_I18N_KEYS) {
      const enTemplate = catalogTemplate(legacy_en as CatalogLike, key);
      const ptTemplate = catalogTemplate(legacy_pt as CatalogLike, key);

      expect(extractPlaceholders(ptTemplate)).toEqual(extractPlaceholders(enTemplate));
    }
  });

  it.each(CARD_I18N_KEYS)('resolves %s through tService in en and pt with interpolation', ({ key, vars }) => {
    // English (default service locale)
    const english = tService(key, vars);
    expect(english).not.toBe(key);
    expect(english).not.toBe(`services.${key}`);
    for (const value of Object.values(vars || {})) {
      expect(english).toContain(value);
    }

    // Portuguese
    getI18nService().setLocale('pt');
    const portuguese = tService(key, vars);
    expect(portuguese).not.toBe(key);
    expect(portuguese).not.toBe(`services.${key}`);
    for (const value of Object.values(vars || {})) {
      expect(portuguese).toContain(value);
    }

    // The pt catalog (not an English fallback) must have served the value.
    const enTemplate = catalogTemplate(legacy_en as CatalogLike, key);
    const ptTemplate = catalogTemplate(legacy_pt as CatalogLike, key);
    if (ptTemplate !== enTemplate) {
      expect(portuguese).toBe(interpolateTemplate(ptTemplate, vars));
    }

    // Interpolation must actually replace placeholders in both locales.
    for (const placeholder of extractPlaceholders(enTemplate)) {
      if (vars?.[placeholder] !== undefined) {
        expect(english).not.toContain(`{${placeholder}}`);
        expect(portuguese).not.toContain(`{${placeholder}}`);
      }
    }
  });

  it('renders the card end to end from the pt catalog (the English belt stays behind in pt)', async () => {
    getI18nService().setLocale('pt');
    const engine = new ApprovalCardEngine();
    const subject = 'selfmod/apply';
    const reason = 'Apply the proposed changeset after approval';

    // Plain surface: no clickable buttons, so the decision commands land in
    // the body — exactly the orchestrator's closure scenario.
    const plain = await engine.render({
      subject,
      reason,
      approval: { permissionId: 'perm-1' },
      channel: 'plain',
    });

    const ptTemplate = (key: string): string => catalogTemplate(legacy_pt as CatalogLike, key);

    expect(plain.usedNativeButtons).toBe(false);
    expect(plain.surfaceResponse.actions).toEqual([]);
    expect(plain.surfaceResponse.title).toBe(
      interpolateTemplate(ptTemplate('cards.title'), { subject }),
    );
    expect(plain.text).toContain(interpolateTemplate(ptTemplate('cards.title'), { subject }));
    expect(plain.text).toContain(
      interpolateTemplate(ptTemplate('cards.item'), { ordinal: '1', subject }),
    );
    expect(plain.text).toContain(
      interpolateTemplate(ptTemplate('cards.ref'), { shortId: 'perm-1' }),
    );
    expect(plain.text).toContain(ptTemplate('cards.noButtons'));
    expect(plain.text).toContain(ptTemplate('cards.listPending'));

    // Button-affording surface: the instruction and the action labels must
    // come from the pt catalog too, across every approve scope.
    const rich = await engine.render({
      subject,
      reason,
      approval: { permissionId: 'perm-1' },
      channel: 'telegram',
      actions: [
        { action: 'approve' },
        { action: 'approve', scope: 'session' },
        { action: 'approve', scope: 'workspace' },
        { action: 'approve', scope: 'persistent' },
        { action: 'reject' },
      ],
    });

    expect(rich.usedNativeButtons).toBe(true);
    expect(rich.text).toContain(
      interpolateTemplate(ptTemplate('cards.useButtons'), {
        approve: '/approve 1',
        reject: '/reject 1',
      }),
    );
    expect(rich.surfaceResponse.actions?.map((action) => action.label)).toEqual([
      ptTemplate('cards.actions.approve.once'),
      ptTemplate('cards.actions.approve.session'),
      ptTemplate('cards.actions.approve.workspace'),
      ptTemplate('cards.actions.approve.persistent'),
      ptTemplate('cards.actions.reject'),
    ]);

    // Belt closure: no English engine text (belt or en catalog) renders in pt.
    const renderedSurfaces = [
      plain.text,
      rich.text,
      (rich.surfaceResponse.actions ?? []).map((action) => action.label ?? '').join('\n'),
    ];
    const e2eVars: Record<string, Record<string, string>> = {
      'cards.title': { subject },
      'cards.item': { ordinal: '1', subject },
      'cards.ref': { shortId: 'perm-1' },
      'cards.useButtons': { approve: '/approve 1', reject: '/reject 1' },
    };
    for (const { key } of CARD_I18N_KEYS) {
      const englishText = interpolateTemplate(
        catalogTemplate(legacy_en as CatalogLike, key),
        e2eVars[key],
      );
      for (const surface of renderedSurfaces) {
        expect(surface).not.toContain(englishText);
      }
    }
  });
});
