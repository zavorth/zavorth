/**
 * Generates bin/lib/i18n-strings.json from the native product-chrome section
 * of every builtin locale catalog, so the offline bin layer (.cjs) can serve
 * localized chrome without importing TypeScript catalogs.
 *
 *   npx tsx scripts/generate-bin-i18n-table.ts          (write the table)
 *   npx tsx scripts/generate-bin-i18n-table.ts --check  (verify, exit 1 on drift)
 *
 * Shape: { [key]: { [locale]: value } } with English always present.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CATALOGS_DIR = path.join(ROOT, 'src', 'i18n', 'catalogs');
const TARGET = path.join(ROOT, 'bin', 'lib', 'i18n-strings.json');

const LOCALES = [
  'af', 'ar', 'bg', 'bn', 'cs', 'da', 'de', 'el', 'es', 'fa', 'fi', 'fr', 'ga',
  'he', 'hi', 'hu', 'id', 'it', 'ja', 'ko', 'ms', 'nl', 'no', 'phi', 'pl', 'pt',
  'ro', 'ru', 'sk', 'sv', 'th', 'tr', 'uk', 'vi', 'zh', 'zh-hant',
];

async function buildTable(): Promise<string> {
  const byLocale = new Map();
  for (const locale of ['en', ...LOCALES]) {
    const module = await import(pathToFileUrl(path.join(CATALOGS_DIR, `${locale}.ts`)));
    const catalog = Object.values(module).find(
      (value) => value && typeof value === 'object' && 'native' in (value as Record<string, unknown>),
    ) as { native?: Record<string, string> } | undefined;
    const native = catalog?.native;
    if (native && Object.keys(native).length > 0) {
      byLocale.set(locale, native);
    }
  }

  const english = byLocale.get('en');
  if (!english) {
    console.error('[bin-i18n-table] FAIL: English catalog carries no native section.');
    process.exit(1);
  }

  const table: Record<string, Record<string, string>> = {};
  for (const key of Object.keys(english).sort()) {
    const entry: Record<string, string> = { en: english[key] };
    for (const [locale, native] of byLocale) {
      if (locale === 'en') continue;
      const value = native[key];
      if (typeof value === 'string' && value.length > 0) {
        entry[locale] = value;
      }
    }
    table[key] = entry;
  }
  return `${JSON.stringify(table, null, 2)}\n`;
}

function pathToFileUrl(target: string): string {
  return `file:///${target.replace(/\\/g, '/').replace(/ /g, '%20')}`;
}

async function main(): Promise<void> {
  const table = await buildTable();

  // A Windows checkout with `core.autocrlf=true` stores this file with CRLF
  // while the generator emits LF. Compare and write in the line ending the
  // working copy already uses, so the gate reports catalog drift only.
  const normalizeEol = (value: string): string => value.replace(/\r\n/g, '\n');

  if (process.argv.includes('--check')) {
    const current = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, 'utf8') : null;
    if (current === null || normalizeEol(current) !== normalizeEol(table)) {
      console.error(
        '[bin-i18n-table] FAIL: bin/lib/i18n-strings.json is out of sync with the catalog native sections. ' +
          'Run: npx tsx scripts/generate-bin-i18n-table.ts',
      );
      process.exit(1);
    }
    console.log('[bin-i18n-table] OK: bin/lib/i18n-strings.json matches the catalogs.');
    process.exit(0);
  }

  const existing = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, 'utf8') : '';
  const payload = existing.includes('\r\n') ? table.replace(/\n/g, '\r\n') : table;
  fs.writeFileSync(TARGET, payload);
  console.log(`[bin-i18n-table] wrote ${path.relative(ROOT, TARGET)} (${Object.keys(table).length} keys).`);
}

void main();
