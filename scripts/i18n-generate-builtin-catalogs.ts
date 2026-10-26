/**
 * Generates builtin catalog files for registry locales that do not ship one.
 *
 * Runs the real on-demand pipeline (sectioned per-key engine with translation
 * memory, chunked synthesis, and every validation gate) through the governed
 * LLM runtime bridge, then writes each catalog as a compact English-overlay
 * module, registers it in the catalogs index, and removes the locale from the
 * coverage-diff allowlist budget.
 *
 * Usage:
 *   npx tsx scripts/i18n-generate-builtin-catalogs.ts
 *   npx tsx scripts/i18n-generate-builtin-catalogs.ts --locales=bg,el
 *   npx tsx scripts/i18n-generate-builtin-catalogs.ts --selftest
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  ZavorthOnDemandTranslationService,
  type TranslationProviderBridge,
} from '../src/services/localization/ZavorthOnDemandTranslationService.js';
import { ZavorthLlmTranslationBridge } from '../src/services/localization/ZavorthLlmTranslationBridge.js';
import {
  collectOverlayLeaves,
} from '../src/i18n/catalogs/catalogOverlay.ts.js';
import type { LocalizationCatalog } from '../src/services/localization/localeContracts.js';
import { CURATED_LOCALES, SUPPORTED_LOCALES } from '../src/services/localization/localeContracts.js';
import { TranslationMemory } from '../src/services/localization/translation-memory.js';

interface RunOptions {
  locales: readonly string[];
  catalogsDir: string;
  allowlistPath: string | null;
  bridge: TranslationProviderBridge;
  storageDir?: string;
}

const SOURCE_MARKER = 'SOURCE JSON:\n';

function echoSelftestBridge(): TranslationProviderBridge {
  return {
    async completePrompt(prompt: string) {
      const source = JSON.parse(
        prompt.slice(prompt.indexOf(SOURCE_MARKER) + SOURCE_MARKER.length),
      ) as Record<string, string>;
      const translated: Record<string, string> = {};
      for (const [key, value] of Object.entries(source)) {
        translated[key] = `${value}-T`;
      }
      return JSON.stringify(translated);
    },
  };
}

function formatOverlayModule(locale: string, overlay: Record<string, unknown>): string {
  const body = JSON.stringify(overlay, null, 2);
  return [
    '/**',
    ` * Generated builtin catalog for "${locale}" (on-demand engine, English overlay).`,
    ' * Regenerate with: npx tsx scripts/i18n-generate-builtin-catalogs.ts',
    ' */',
    "import type { LocalizationCatalog } from '../src/services/localization/localeContracts.ts.js';",
    "import { overlayOnEnglish } from '../src/i18n/catalogs/catalogOverlay.ts.js';",
    '',
    `export const ${localeToIdentifier(locale)}: LocalizationCatalog = overlayOnEnglish(${body});`,
    '',
  ].join('\n');
}

function localeToIdentifier(locale: string): string {
  if (locale.includes('-')) {
    const [language, region] = locale.split('-');
    return `${language}${region.charAt(0).toUpperCase()}${region.slice(1)}`;
  }
  return locale;
}

function builtinCatalogExists(catalogsDir: string, locale: string): boolean {
  return fs.existsSync(path.join(catalogsDir, `${locale}.ts`));
}

/**
 * The English base is the supported locale whose catalog is NOT an overlay:
 * it is the source every other catalog extends, so --force must never
 * regenerate it. Derived from file content, never a hardcoded code.
 */
function resolveEnglishBase(catalogsDir: string): string {
  for (const locale of SUPPORTED_LOCALES) {
    const file = path.join(catalogsDir, `${locale}.ts`);
    if (!fs.existsSync(file)) continue;
    if (!fs.readFileSync(file, 'utf8').includes('overlayOnEnglish(')) {
      return locale;
    }
  }
  throw new Error('Could not find the non-overlay English base catalog among supported locales.');
}

function registerInIndex(catalogsDir: string, locale: string): void {
  const indexPath = path.join(catalogsDir, 'index.ts');
  const current = fs.readFileSync(indexPath, 'utf8');
  const identifier = localeToIdentifier(locale);
  const importLine = `import { ${identifier} } from './${locale}.js';`;
  if (current.includes(importLine)) {
    return;
  }
  const importAnchor = "import { hu } from '../src/i18n/catalogs/hu.ts.js';";
  const updated = current.replace(importAnchor, `${importAnchor}\n${importLine}`);
  const entryLine = `  ${locale.includes('-') ? `'${locale}'` : locale},`;
  const entryAnchor = '  hu,';
  const withEntry = updated.replace(entryAnchor, `${entryAnchor}\n${entryLine}`);
  if (withEntry === updated && !updated.includes(importLine)) {
    throw new Error(`failed to register ${locale} in catalogs/index.ts`);
  }
  fs.writeFileSync(indexPath, withEntry, 'utf8');
}

function removeFromAllowlist(allowlistPath: string, locale: string): void {
  const allowlist = JSON.parse(fs.readFileSync(allowlistPath, 'utf8')) as {
    missingLocales: string[];
    keyBudgets: Record<string, number>;
  };
  allowlist.missingLocales = allowlist.missingLocales.filter((entry) => entry !== locale);
  fs.writeFileSync(allowlistPath, `${JSON.stringify(allowlist, null, 2)}\n`, 'utf8');
}

async function generateLocale(locale: string, options: RunOptions): Promise<void> {
  const service = new ZavorthOnDemandTranslationService({
    ...(options.storageDir ? { storageDir: options.storageDir } : {}),
    providerBridge: options.bridge,
    translationMemory: new TranslationMemory(
      options.storageDir ? { storageDir: path.join(options.storageDir, 'tm') } : {},
    ),
  });
  const catalog = await service.getOrTranslateCatalog(locale);
  const overlay = collectOverlayLeaves(catalog as LocalizationCatalog);
  const moduleSource = formatOverlayModule(locale, overlay);
  const targetPath = path.join(options.catalogsDir, `${locale}.ts`);
  fs.writeFileSync(targetPath, moduleSource, 'utf8');
  const leafCount = countLeaves(overlay);
  console.log(`generated ${locale}: ${leafCount} translated leaf(ves), ${path.relative(process.cwd(), targetPath)}`);
  if (options.allowlistPath) {
    registerInIndex(options.catalogsDir, locale);
    removeFromAllowlist(options.allowlistPath, locale);
  }
}

function countLeaves(node: Record<string, unknown>): number {
  let total = 0;
  for (const value of Object.values(node)) {
    if (typeof value === 'string') {
      total += 1;
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      total += countLeaves(value as Record<string, unknown>);
    }
  }
  return total;
}

async function run(options: RunOptions): Promise<void> {
  for (const locale of options.locales) {
    await generateLocale(locale, options);
  }
}

async function selftest(): Promise<void> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-catalog-gen-'));
  const original = fs.readFileSync(
    path.join(process.cwd(), 'src', 'services', 'localization', 'catalogs', 'index.ts'),
    'utf8',
  );
  try {
    await run({
      locales: ['xx'],
      catalogsDir: tmp,
      allowlistPath: null,
      bridge: echoSelftestBridge(),
      storageDir: path.join(tmp, 'storage'),
    });
    const generated = fs.readFileSync(path.join(tmp, 'xx.ts'), 'utf8');
    if (!generated.includes('overlayOnEnglish(') || !generated.includes('export const xx')) {
      throw new Error('selftest: generated module is malformed');
    }
    if (!/-T"/.test(generated)) {
      throw new Error('selftest: overlay carries no translated leaves');
    }
    console.log('selftest OK: overlay module generated with translated leaves');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.writeFileSync(
      path.join(process.cwd(), 'src', 'services', 'localization', 'catalogs', 'index.ts'),
      original,
      'utf8',
    );
  }
}

async function main(): Promise<void> {
  if (process.argv.includes('--selftest')) {
    await selftest();
    return;
  }

  const root = process.cwd();
  const catalogsDir = path.join(root, 'src', 'services', 'localization', 'catalogs');
  const allowlistPath = path.join(root, 'scripts', 'i18n-coverage-allowlist.json');
  const allowlist = JSON.parse(fs.readFileSync(allowlistPath, 'utf8')) as { missingLocales: string[] };

  const localesArg = process.argv.find((arg) => arg.startsWith('--locales='));
  const requested = localesArg
    ? localesArg.slice('--locales='.length).split(',').map((entry) => entry.trim()).filter(Boolean)
    : allowlist.missingLocales.filter((locale) => SUPPORTED_LOCALES.includes(locale as never));

  // A catalog only carries the English namespaces it was generated from, so a
  // newly added English namespace silently falls back to English until the
  // existing catalog is regenerated. --force re-translates them. The English
  // base itself is always excluded: it is the source, never a target (derived
  // from the overlay contract, not a literal code).
  const force = process.argv.includes('--force');
  const englishBase = resolveEnglishBase(catalogsDir);
  // Full-run default excludes curated catalogs: they are maintained by hand and
  // must not be overwritten by AI output. An explicit --locales can still target
  // them (operator intent), except the English base, which is always the source.
  const curated = new Set<string>(CURATED_LOCALES as readonly string[]);
  const allTargets = SUPPORTED_LOCALES.filter((locale) => !curated.has(locale));
  const targets = force && requested.length === 0
    ? allTargets
    : requested.filter((locale) => locale !== englishBase);
  const pending = force ? targets : targets.filter((locale) => !builtinCatalogExists(catalogsDir, locale));
  if (pending.length === 0) {
    console.log('nothing to generate: every requested locale already has a builtin catalog');
    return;
  }

  // Provider and model stay optional: the governed runtime owns routing and
  // credentials, and these only narrow the route when an operator sets them.
  await run({
    locales: pending,
    catalogsDir,
    allowlistPath,
    bridge: new ZavorthLlmTranslationBridge(
      process.env.ZAVORTH_I18N_PROVIDER,
      process.env.ZAVORTH_I18N_MODEL,
    ),
  });
  console.log('done: regenerate the coverage baseline only if drift budgets changed');
}

void main();
