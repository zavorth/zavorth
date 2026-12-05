import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENGLISH_DICTIONARY } from '../packages/zavorth-ui/src/i18n/dictionary.js';
import { RAW_DICTIONARIES } from '../packages/zavorth-ui/src/i18n/dictionaries/index.js';
import {
  createTranslationUnit,
  isAmbiguousLabel,
} from '../src/i18n/localization/translation-unit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outputPath = path.join(root, '.tmp', 'ui-bleed-report.json');

interface Entry {
  readonly key: string;
  readonly source: string;
  readonly kind: string;
}

interface LocaleReport {
  readonly locale: string;
  missing: number;
  identical: number;
  technical: number;
  invariant: number;
  ambiguous: number;
  unresolved: number;
  entries: Entry[];
}

function isPaletteName(key: string): boolean {
  return key.startsWith('theme.skin.') && !key.endsWith('.description');
}

function isTechnicalLabel(key: string, value: string): boolean {
  if (isPaletteName(key)) return true;
  if (key === 'codex.studio.spatialMeta') return true;
  if (key === 'starmap.depth1Hop' || key === 'starmap.depth2Hop') return true;
  if (key.startsWith('viewport.') || key.startsWith('workspace.viewport.')) return true;
  if (key.startsWith('studio.viewport.')) return true;
  if (key.startsWith('codex.customize.time')) return true;
  if (/^~\d+\s*min$/u.test(value)) return true;
  return false;
}

const FORCED_TRANSLATION_KEYS = new Set([
  'settings.general.interfaceMode.simple',
  'settings.general.interfaceMode.advanced',
]);

const locales = Object.keys(RAW_DICTIONARIES).filter((locale) => locale !== 'en');
const reports: LocaleReport[] = [];
let totalMissing = 0;
let totalIdentical = 0;
let totalTechnical = 0;
let totalInvariant = 0;
let totalAmbiguous = 0;
let totalUnresolved = 0;

for (const locale of locales) {
  const raw = RAW_DICTIONARIES[locale as keyof typeof RAW_DICTIONARIES] as Record<string, string>;
  const report: LocaleReport = {
    locale,
    missing: 0,
    identical: 0,
    technical: 0,
    invariant: 0,
    ambiguous: 0,
    unresolved: 0,
    entries: [],
  };

  for (const [key, source] of Object.entries(ENGLISH_DICTIONARY)) {
    const value = raw[key];
    if (value === undefined) {
      report.missing += 1;
      continue;
    }
    if (value !== source) continue;
    report.identical += 1;
    if (isTechnicalLabel(key, source)) {
      report.technical += 1;
      continue;
    }
    const unit = createTranslationUnit(source, { key });
    if (unit.kind === 'invariant') {
      report.invariant += 1;
      continue;
    }
    if (isAmbiguousLabel(unit) && !FORCED_TRANSLATION_KEYS.has(key)) {
      report.ambiguous += 1;
      continue;
    }
    report.unresolved += 1;
    report.entries.push({ key, source, kind: unit.kind });
  }

  totalMissing += report.missing;
  totalIdentical += report.identical;
  totalTechnical += report.technical;
  totalInvariant += report.invariant;
  totalAmbiguous += report.ambiguous;
  totalUnresolved += report.unresolved;
  reports.push(report);
}

reports.sort((left, right) => right.unresolved - left.unresolved || left.locale.localeCompare(right.locale));

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(
  outputPath,
  JSON.stringify(
    {
      locales: reports.length,
      totalMissing,
      totalIdentical,
      totalTechnical,
      totalInvariant,
      totalAmbiguous,
      totalUnresolved,
      reports,
    },
    null,
    2,
  ) + '\n',
  'utf8',
);

console.log(`locales=${reports.length} en=${Object.keys(ENGLISH_DICTIONARY).length}`);
console.log(
  `missing=${totalMissing} identical=${totalIdentical} technical=${totalTechnical} ` +
    `invariant=${totalInvariant} ambiguous=${totalAmbiguous} unresolved=${totalUnresolved}`,
);
for (const report of reports) {
  console.log(
    `${report.locale.padEnd(8)} missing=${String(report.missing).padStart(2)} ` +
      `identical=${String(report.identical).padStart(3)} technical=${String(report.technical).padStart(3)} ` +
      `invariant=${String(report.invariant).padStart(3)} ambiguous=${String(report.ambiguous).padStart(3)} ` +
      `unresolved=${String(report.unresolved).padStart(3)}`,
  );
}
console.log(`report=${outputPath}`);
