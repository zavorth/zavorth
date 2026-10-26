#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * i18n Inventory
 *
 * Read-only audit of every locale inventory and text catalog in the repository.
 * It reports where the same fact (which languages exist, where the text lives)
 * is declared more than once, so the unified registry can become the only owner.
 *
 * Invariant:
 * "One registry declares the languages; one canonical catalog owns the text.
 *  Surface adapters may detect the locale their own way, but must not re-declare
 *  the language list nor author catalog text outside the canonical catalog."
 *
 * Source classifications (Phase 6):
 * - declarer: re-declares a language list. These are the only sources the
 *   localeInventories counter counts; the registry is the one intended
 *   declarer, so any other declarer with locales is drift. New source specs
 *   default to this classification.
 * - canonical / canonical-owned: text owned by the canonical catalog
 *   (curated or generated) â€” reported, never counted as an inventory.
 * - surface-bundle: a documented surface-local offline bundle whose language
 *   LIST is imported from the registry (desktop bundled translations) â€”
 *   reported, excluded from the inventory counter.
 * - vendored-bundle: an absorbed product's own internal catalogs and language
 *   options, owned by the vendored product rather than declared by Zavorth â€”
 *   reported, excluded from the inventory and undeclared-base counters.
 *
 * Usage:
 *   node scripts/i18n-inventory.mjs          # write artifacts + print summary
 *   node scripts/i18n-inventory.mjs --json   # machine output only (no writes)
 *
 * Output artifacts (deterministic, no timestamps):
 *   docs/generated/i18n-inventory.md
 *   docs/generated/i18n-inventory.json
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsonOnly = process.argv.includes('--json');

const CANONICAL_REGISTRY = 'src/services/localization/localeContracts.ts';
const CANONICAL_CATALOG_DIR = 'src/i18n/catalogs';
const LEGACY_CATALOG_DIR = 'src/i18n/catalogs/legacy';

const LOCALE_FILE_PATTERN = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i;
const RTL_BASE_CODES = ['ar', 'he', 'fa', 'ur', 'yi', 'dv', 'ps', 'sd', 'ug'];
const DESKTOP_I18N_INFRA = new Set([
  'catalog',
  'context',
  'define-locale',
  'index',
  'languages',
  'plugin-i18n',
  'remote-catalog',
  'runtime',
  'types',
]);

const DECLARATION_PATTERN =
  /(?:export\s+const\s+)(SUPPORTED_LOCALES|KNOWN_LOCALES|AVAILABLE_LOCALES|LOCALE_LIST|LOCALES)\s*(?::[^=]*)?=\s*\[([\s\S]*?)\]\s*(?:as const)?\s*;/g;

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function readText(relPath) {
  const absPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(absPath)) {
    return null;
  }
  return fs.readFileSync(absPath, 'utf8');
}

function listFiles(relDir, extension) {
  const absDir = path.join(repoRoot, relDir);
  if (!fs.existsSync(absDir)) {
    return null;
  }
  return fs
    .readdirSync(absDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => name.endsWith(extension))
    .sort();
}

function extractQuotedStrings(block) {
  const values = [];
  const pattern = /['"]([^'"]+)['"]/g;
  let match = pattern.exec(block);
  while (match) {
    values.push(match[1]);
    match = pattern.exec(block);
  }
  return values;
}

function extractDeclarations(source) {
  const declarations = {};
  DECLARATION_PATTERN.lastIndex = 0;
  let match = DECLARATION_PATTERN.exec(source);
  while (match) {
    declarations[match[1]] = extractQuotedStrings(match[2]);
    match = DECLARATION_PATTERN.exec(source);
  }
  return declarations;
}

function extractSet(source, constName) {
  const pattern = new RegExp(`${constName}\\s*=\\s*new Set<[^>]*>\\(\\[([\\s\\S]*?)\\]\\)`);
  const match = pattern.exec(source);
  return match ? extractQuotedStrings(match[1]) : [];
}

function extractScalar(source, constName) {
  const pattern = new RegExp(`${constName}\\s*=\\s*['"]([^'"]+)['"]`);
  const match = pattern.exec(source);
  return match ? match[1] : null;
}

function localeNamesFromDir(relDir, options) {
  const files = listFiles(relDir, options.extension);
  if (files === null) {
    return null;
  }
  return files
    .map((name) => name.slice(0, name.length - options.extension.length))
    .filter((base) => !(options.exclude ?? new Set()).has(base))
    .filter((base) => LOCALE_FILE_PATTERN.test(base))
    .sort();
}

function baseOf(tag) {
  return tag.toLowerCase().split('-')[0];
}

function countKeys(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return 0;
  }
  let total = 0;
  for (const child of Object.values(value)) {
    total += 1;
    total += countKeys(child);
  }
  return total;
}

function jsonCatalogStats(relDir) {
  const files = listFiles(relDir, '.json');
  if (files === null) {
    return null;
  }
  const perLocale = {};
  for (const name of files) {
    const base = name.slice(0, name.length - '.json'.length);
    if (!LOCALE_FILE_PATTERN.test(base)) {
      continue;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(repoRoot, relDir, name), 'utf8'));
      perLocale[base] = countKeys(parsed);
    } catch (error) {
      perLocale[base] = -1;
      console.error(`[i18n-inventory] unreadable JSON catalog: ${toPosix(path.join(relDir, name))} (${error.message})`);
    }
  }
  return perLocale;
}

function extractArrayLoose(source, constName) {
  const pattern = new RegExp(`const\\s+${constName}[^=]*=\\s*\\[([\\s\\S]*?)\\]\\s*(?:as const)?;`);
  const match = pattern.exec(source);
  return match ? extractQuotedStrings(match[1]) : [];
}

function buildSourceSpecs() {
  return [
    { id: 'registry', label: 'Unified locale registry', kind: 'declaration', path: CANONICAL_REGISTRY, declaration: 'SUPPORTED_LOCALES', classification: 'declarer' },
    { id: 'facade-types', label: 'Runtime i18n types', kind: 'declaration', path: 'src/i18n/types.ts', declaration: 'KNOWN_LOCALES', classification: 'declarer' },
    {
      id: 'catalog-canonical',
      label: 'Canonical catalogs',
      kind: 'catalog-ts',
      path: CANONICAL_CATALOG_DIR,
      exclude: new Set(['index', 'providerInterviewCatalogs']),
      classification: 'canonical',
    },
    { id: 'catalog-legacy', label: 'Legacy catalogs', kind: 'catalog-ts', path: LEGACY_CATALOG_DIR, exclude: new Set(['index']), classification: 'canonical' },
    {
      id: 'gateway-materialized',
      label: 'AI gateway materialized messages',
      kind: 'catalog-json',
      path: 'src/i18n/catalogs/gateway/messages',
      classification: 'canonical-owned',
    },
    { id: 'agent-shell', label: 'Agent shell locale JSON', kind: 'catalog-json', path: 'agent/locales', classification: 'declarer' },
    { id: 'cli-locales', label: 'CLI locale catalogs', kind: 'catalog-ts', path: 'src/presentation/cli//locales', classification: 'declarer' },
    {
      id: 'code-cli-tui',
      label: 'Code CLI TUI locales',
      kind: 'catalog-ts',
      path: 'packages/code/cli/src/cli/cmd/tui/i18n',
      classification: 'vendored-bundle',
    },
    {
      id: 'desktop-bundled',
      label: 'Desktop bundled locales',
      kind: 'catalog-ts',
      path: 'apps/zavorth-desktop/src/i18n',
      exclude: DESKTOP_I18N_INFRA,
      classification: 'surface-bundle',
    },
    {
      id: 'code-ui',
      label: 'Code package UI locales',
      kind: 'catalog-ts',
      path: 'packages/code/ui/src/i18n',
      exclude: DESKTOP_I18N_INFRA,
      classification: 'vendored-bundle',
    },
  ];
}

export function collectInventory() {
  const registrySource = readText(CANONICAL_REGISTRY) ?? '';
  const canonicalLocales = (extractDeclarations(registrySource).SUPPORTED_LOCALES ?? []).slice().sort();
  const rtlLocales = extractSet(registrySource, 'RTL_LOCALES').slice().sort();

  const facadeSource = readText('src/i18n/types.ts') ?? '';
  const defaultLocale = extractScalar(facadeSource, 'DEFAULT_LOCALE');
  const namespaceList = extractArrayLoose(facadeSource, 'NAMESPACE_LIST').slice().sort();

  const sources = [];
  for (const spec of buildSourceSpecs()) {
    let locales = null;
    let keyCounts = null;

    if (spec.kind === 'declaration') {
      const source = readText(spec.path);
      locales = source === null ? null : (extractDeclarations(source)[spec.declaration] ?? []).slice().sort();
    } else if (spec.kind === 'catalog-ts') {
      locales = localeNamesFromDir(spec.path, { extension: '.ts', exclude: spec.exclude });
    } else {
      keyCounts = jsonCatalogStats(spec.path);
      locales = keyCounts === null ? null : Object.keys(keyCounts).sort();
    }

    sources.push({
      id: spec.id,
      label: spec.label,
      path: toPosix(spec.path),
      present: locales !== null,
      locales: locales ?? [],
      localeCount: (locales ?? []).length,
      keyCounts,
      classification: spec.classification ?? 'declarer',
    });
  }

  return {
    canonical: {
      registryPath: CANONICAL_REGISTRY,
      catalogDir: CANONICAL_CATALOG_DIR,
      legacyCatalogDir: LEGACY_CATALOG_DIR,
      defaultLocale,
      namespaceList,
      locales: canonicalLocales,
      rtlLocales,
    },
    sources,
  };
}

function groupByBase(locales) {
  const groups = new Map();
  for (const tag of locales) {
    const base = baseOf(tag);
    if (!groups.has(base)) {
      groups.set(base, []);
    }
    groups.get(base).push(tag);
  }
  return groups;
}

export function analyzeInventory(inventory) {
  const canonicalBases = [...new Set(inventory.canonical.locales.map(baseOf))].sort();
  const canonicalBaseSet = new Set(canonicalBases);

  const sourceReports = inventory.sources.map((source) => {
    const groups = groupByBase(source.locales);
    const duplicateBaseGroups = [...groups.entries()]
      .filter(([, tags]) => tags.length > 1)
      .map(([base, tags]) => ({ base, tags: tags.slice().sort() }))
      .sort((a, b) => a.base.localeCompare(b.base));
    const bases = [...groups.keys()].sort();
    return {
      id: source.id,
      label: source.label,
      path: source.path,
      present: source.present,
      locales: source.locales,
      localeCount: source.localeCount,
      keyCounts: source.keyCounts,
      classification: source.classification ?? 'declarer',
      bases,
      duplicateBaseGroups,
      undeclaredBases: bases.filter((base) => !canonicalBaseSet.has(base)),
      missingBases: canonicalBases.filter((base) => !bases.includes(base)),
    };
  });

  const byId = (id) => sourceReports.find((source) => source.id === id);
  const registryDuplicates = byId('registry')?.duplicateBaseGroups ?? [];
  const catalogBases = new Set(
    [byId('catalog-canonical'), byId('catalog-legacy')]
      .filter((source) => Boolean(source))
      .flatMap((source) => source.bases),
  );
  const rtlDeclaredBases = [...new Set(inventory.canonical.rtlLocales.map(baseOf))].sort();
  const rtlWithoutCatalog = rtlDeclaredBases.filter((base) => !catalogBases.has(base));
  const catalogRtlUndeclared = RTL_BASE_CODES.filter((code) => catalogBases.has(code) && !rtlDeclaredBases.includes(code));

  const PARALLEL_SOURCE_IDS = [
    'agent-shell',
    'cli-locales',
    'code-cli-tui',
    'desktop-bundled',
    'control-shell',
    'desktop-legacy',
    'code-ui',
  ];
  // A surface bundle that has converged with the registry - every declared
  // language present, none rogue - is a completed surface artifact, not
  // growing debt: the parallel counter polices growth TOWARD completeness,
  // so a converged bundle drops out of the count and returns the moment it
  // regresses (a locale goes missing, a rogue one appears). Vendored and
  // declarer sources stay counted regardless of completeness.
  const parallelSources = sourceReports.filter(
    (source) =>
      source.present &&
      PARALLEL_SOURCE_IDS.includes(source.id) &&
      !(
        source.classification === 'surface-bundle' &&
        source.missingBases.length === 0 &&
        source.undeclaredBases.length === 0
      ),
  );
  // Zavorth-owned bases exclude vendored products and documented surface
  // bundles: their internal language options are not Zavorth declarations.
  const zavorthOwnedReports = sourceReports.filter(
    (source) => source.classification !== 'vendored-bundle' && source.classification !== 'surface-bundle',
  );
  const allBases = new Set(zavorthOwnedReports.flatMap((source) => source.bases));

  return {
    canonicalBases,
    sourceReports,
    registryDuplicates,
    rtlWithoutCatalog,
    catalogRtlUndeclared,
    undeclaredBasesAnywhere: [...allBases].filter((base) => !canonicalBaseSet.has(base)).sort(),
    parallelCatalogSources: parallelSources.map((source) => source.id),
    parallelCatalogFileCount: parallelSources.reduce((total, source) => total + source.localeCount, 0),
    distinctBasesAnywhere: allBases.size,
  };
}

export function buildFindings(analysis) {
  const findings = [];

  if (analysis.registryDuplicates.length > 0) {
    findings.push({
      id: 'INV-01',
      severity: 'high',
      message: 'The registry declares the same base language with more than one tag.',
      detail: analysis.registryDuplicates.map((group) => `${group.base}: ${group.tags.join(', ')}`).join(' | '),
    });
  }

  const duplicateSources = analysis.sourceReports.filter(
    (source) => source.id !== 'registry' && source.duplicateBaseGroups.length > 0,
  );
  if (duplicateSources.length > 0) {
    findings.push({
      id: 'INV-02',
      severity: 'high',
      message: 'A catalog set stores the same base language in more than one file.',
      detail: duplicateSources
        .map((source) => `${source.id}: ${source.duplicateBaseGroups.map((group) => group.tags.join('/')).join(', ')}`)
        .join(' | '),
    });
  }

  if (analysis.rtlWithoutCatalog.length > 0 || analysis.catalogRtlUndeclared.length > 0) {
    findings.push({
      id: 'INV-03',
      severity: 'medium',
      message: 'RTL declaration and catalog coverage disagree.',
      detail: `declared without catalog: ${analysis.rtlWithoutCatalog.join(', ') || 'none'}; catalog without RTL declaration: ${analysis.catalogRtlUndeclared.join(', ') || 'none'}`,
    });
  }

  const inventorySources = analysis.sourceReports.filter(
    (source) =>
      source.present && source.localeCount > 0 && source.classification === 'declarer',
  );
  if (inventorySources.length > 1) {
    findings.push({
      id: 'INV-04',
      severity: 'medium',
      message: 'More than the registry declares or ships a locale list (declarer classification).',
      detail: inventorySources.map((source) => `${source.id} (${source.localeCount})`).join(', '),
    });
  }

  if (analysis.parallelCatalogFileCount > 0) {
    findings.push({
      id: 'INV-05',
      severity: 'medium',
      message: 'Catalog text lives outside the canonical catalog directory.',
      detail: `${analysis.parallelCatalogFileCount} files in: ${analysis.parallelCatalogSources.join(', ')}`,
    });
  }

  if (analysis.undeclaredBasesAnywhere.length > 0) {
    findings.push({
      id: 'INV-06',
      severity: 'medium',
      message: 'Languages exist in Zavorth-owned catalogs but are absent from the registry.',
      detail: analysis.undeclaredBasesAnywhere.join(', '),
    });
  }

  return findings;
}

export function buildMetrics(inventory, analysis) {
  const inventories = analysis.sourceReports.filter(
    (source) =>
      source.present && source.localeCount > 0 && source.classification === 'declarer',
  );
  return {
    registryLocales: inventory.canonical.locales.length,
    registryDuplicateBaseGroups: analysis.registryDuplicates.length,
    localeInventories: inventories.length,
    parallelCatalogFiles: analysis.parallelCatalogFileCount,
    undeclaredBaseLanguages: analysis.undeclaredBasesAnywhere.length,
    rtlGaps: analysis.rtlWithoutCatalog.length + analysis.catalogRtlUndeclared.length,
  };
}

function formatList(values, limit) {
  if (values.length === 0) {
    return '-';
  }
  if (values.length <= limit) {
    return values.join(', ');
  }
  return `${values.slice(0, limit).join(', ')} (+${values.length - limit} more)`;
}

export function buildMarkdown(inventory, analysis, findings) {
  const lines = [];
  lines.push('# i18n inventory (generated)');
  lines.push('');
  lines.push('> Generated by `scripts/i18n-inventory.mjs`. Do not edit by hand.');
  lines.push('> Regenerate with `npm run i18n:inventory`.');
  lines.push('');
  lines.push('Invariant: one registry declares the languages; one canonical catalog owns the text.');
  lines.push('Surface adapters may detect the locale their own way, but must not re-declare the list.');
  lines.push('');
  lines.push('## Canonical registry');
  lines.push('');
  lines.push(`- Registry: \`${inventory.canonical.registryPath}\``);
  lines.push(`- Canonical catalog: \`${inventory.canonical.catalogDir}\``);
  lines.push(`- Legacy catalog: \`${inventory.canonical.legacyCatalogDir}\``);
  lines.push(`- Default locale: \`${inventory.canonical.defaultLocale ?? 'unset'}\``);
  lines.push(`- Declared locales: **${inventory.canonical.locales.length}**`);
  lines.push(`- RTL locales: ${formatList(inventory.canonical.rtlLocales, 50)}`);
  lines.push(`- Namespaces: ${formatList(inventory.canonical.namespaceList, 50)}`);
  lines.push('');
  lines.push('## Sources');
  lines.push('');
  lines.push('| Source | Path | Class | Locales | Base languages | Duplicate tags | Missing vs registry |');
  lines.push('| --- | --- | --- | ---: | ---: | --- | ---: |');
  for (const source of analysis.sourceReports) {
    const duplicateText = source.duplicateBaseGroups.map((group) => group.tags.join('/')).join(', ') || '-';
    const localeCell = source.present ? String(source.localeCount) : 'missing';
    lines.push(
      `| \`${source.id}\` | \`${source.path}\` | ${source.classification ?? 'declarer'} | ${localeCell} | ${source.bases.length} | ${duplicateText} | ${source.missingBases.length} |`,
    );
  }
  lines.push('');
  lines.push('## Findings');
  lines.push('');
  if (findings.length === 0) {
    lines.push('No drift detected.');
  } else {
    lines.push('| ID | Severity | Finding | Detail |');
    lines.push('| --- | --- | --- | --- |');
    for (const finding of findings) {
      lines.push(`| ${finding.id} | ${finding.severity} | ${finding.message} | ${finding.detail} |`);
    }
  }
  lines.push('');
  lines.push('## Metrics frozen by the i18n ratchet');
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('| --- | ---: |');
  for (const [key, value] of Object.entries(buildMetrics(inventory, analysis))) {
    lines.push(`| \`${key}\` | ${value} |`);
  }
  lines.push('');
  lines.push('## Coverage gaps');
  lines.push('');
  lines.push(`- Languages present somewhere but absent from the registry: ${formatList(analysis.undeclaredBasesAnywhere, 40)}`);
  lines.push(`- Distinct base languages found in the repository: ${analysis.distinctBasesAnywhere}`);
  lines.push(`- Catalog files outside the canonical directory: ${analysis.parallelCatalogFileCount} (${analysis.parallelCatalogSources.join(', ') || 'none'})`);
  lines.push('');
  return `${lines.join('\n')}\n`;
}

function writeArtifact(relPath, content) {
  const absPath = path.join(repoRoot, relPath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, content, 'utf8');
  return toPosix(relPath);
}

export function buildPayload(inventory, analysis, findings, metrics) {
  return {
    schemaVersion: 1,
    tool: 'scripts/i18n-inventory.mjs',
    canonical: inventory.canonical,
    metrics,
    findings,
    sources: analysis.sourceReports,
  };
}

function main() {
  const inventory = collectInventory();
  const analysis = analyzeInventory(inventory);
  const findings = buildFindings(analysis);
  const metrics = buildMetrics(inventory, analysis);
  const payload = buildPayload(inventory, analysis, findings, metrics);

  if (jsonOnly) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }

  const markdown = buildMarkdown(inventory, analysis, findings);
  const mdPath = writeArtifact('docs/generated/i18n-inventory.md', markdown);
  const jsonPath = writeArtifact('docs/generated/i18n-inventory.json', `${JSON.stringify(payload, null, 2)}\n`);

  console.log('i18n inventory');
  console.log(`  registry locales:          ${metrics.registryLocales}`);
  console.log(`  locale inventories:        ${metrics.localeInventories}`);
  console.log(`  parallel catalog files:    ${metrics.parallelCatalogFiles}`);
  console.log(`  duplicate base groups:     ${metrics.registryDuplicateBaseGroups}`);
  console.log(`  undeclared base languages: ${metrics.undeclaredBaseLanguages}`);
  console.log(`  RTL gaps:                  ${metrics.rtlGaps}`);
  console.log(`  findings:                  ${findings.length}`);
  console.log(`  artifacts: ${mdPath}, ${jsonPath}`);
}

const invokedDirectly = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  main();
}
