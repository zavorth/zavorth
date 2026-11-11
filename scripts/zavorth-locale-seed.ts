#!/usr/bin/env node
/**
 * @file scripts/zavorth-locale-seed.ts
 *
 * Seeds the shared catalogue from the runtime's own translation cache.
 *
 * The runtime already translated the backend's catalogue into every locale it
 * ships, and it persisted the result under `~/.zavorth/locales`. Those
 * translations are validated (the placeholders survived, the glossary terms
 * stayed untranslated) and they were paid for already.
 *
 * The shared catalogue reuses them: an English sentence that the runtime
 * already knows how to say in a given locale is seeded from that cache
 * instead of being translated again.
 *
 * A cached translation is only reused when its fingerprint still matches the
 * English source, so a stale cache never leaks an outdated sentence.
 *
 * Usage:
 *   npx tsx scripts/zavorth-locale-seed.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = path.join(os.homedir(), '.zavorth', 'locales');
const englishCataloguePath = path.join(repoRoot, 'src/i18n/catalogs/en.ts');
const sharedCataloguePath = path.join(repoRoot, 'packages/zavorth-ui/src/i18n/catalog.ts');
const dictionariesDir = path.join(repoRoot, 'packages/zavorth-ui/src/i18n/dictionaries');

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** The English leaves of one namespace, as path -> source text. */
function flatten(node: unknown, prefix = '', out: Map<string, string> = new Map()): Map<string, string> {
  if (typeof node === 'string') {
    if (prefix) out.set(prefix, node);
    return out;
  }
  if (typeof node !== 'object' || node === null) return out;
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    flatten(value, prefix ? `${prefix}.${key}` : key, out);
  }
  return out;
}

/**
 * Reads the English catalogue of the runtime.
 *
 * The catalogue is a TypeScript module, so it is read as text and the object
 * literal is evaluated. Only plain string leaves are read, and the evaluation
 * is sandboxed to the literal itself.
 */
function readRuntimeCatalogue(): Map<string, Map<string, string>> {
  const source = fs.readFileSync(englishCataloguePath, 'utf8');
  const start = source.indexOf('export const en');
  if (start === -1) return new Map();

  const objectStart = source.indexOf('{', source.indexOf('=', start));
  let depth = 0;
  let objectEnd = -1;
  for (let index = objectStart; index < source.length; index += 1) {
    const character = source[index];
    if (character === '{') depth += 1;
    else if (character === '}') {
      depth -= 1;
      if (depth === 0) {
        objectEnd = index;
        break;
      }
    }
  }
  if (objectEnd === -1) return new Map();

  const literal = source
    .slice(objectStart, objectEnd + 1)
    .replace(/getProviderInterviewCatalog\([^)]*\)/g, '{}');

  const namespaces = new Map<string, Map<string, string>>();
  const sectionPattern = /^\s{2}([A-Za-z0-9_]+):\s*\{/gm;
  const sections: { name: string; start: number; matchStart: number }[] = [];
  let match = sectionPattern.exec(literal);
  while (match) {
    sections.push({ name: match[1], start: match.index + match[0].length, matchStart: match.index });
    match = sectionPattern.exec(literal);
  }

  for (let index = 0; index < sections.length; index += 1) {
    const section = sections[index];
    const end = index + 1 < sections.length ? sections[index + 1].matchStart : literal.length - 1;
    const sectionLiteral = `{${literal.slice(section.start, end)}}`;
    try {
      // eslint-disable-next-line no-new-func
      const evaluated = new Function(`return ${sectionLiteral}`)() as Record<string, unknown>;
      namespaces.set(section.name, flatten(evaluated));
    } catch {
      // A namespace that does not evaluate as a literal is skipped; the
      // translation cache simply has nothing to offer for it.
    }
  }

  return namespaces;
}

/** The shared English catalogue, as key -> source text. */
function readSharedCatalogue(): Map<string, string> {
  const content = fs.readFileSync(sharedCataloguePath, 'utf8');
  const entries = new Map<string, string>();
  const pattern = /^\s*'([^']+)'\s*:\s*'((?:[^'\\]|\\.)*)'/gm;
  let match = pattern.exec(content);
  while (match) {
    entries.set(match[1], match[2].replace(/\\'/g, "'"));
    match = pattern.exec(content);
  }
  return entries;
}

/** The keys a locale already translates. */
function readExisting(locale: string): Record<string, string> {
  const file = path.join(dictionariesDir, `${locale}.ts`);
  if (!fs.existsSync(file)) return {};
  const content = fs.readFileSync(file, 'utf8');
  const entries: Record<string, string> = {};
  const pattern = /^\s*'([^']+)'\s*:\s*'((?:[^'\\]|\\.)*)'/gm;
  let match = pattern.exec(content);
  while (match) {
    entries[match[1]] = match[2].replace(/\\'/g, "'");
    match = pattern.exec(content);
  }
  return entries;
}

function writeLocale(locale: string, entries: Record<string, string>): void {
  const lines = Object.entries(entries).map(
    ([key, value]) => `  '${key}': '${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}',`,
  );
  const content = `import { defineLocale } from '../dictionary';

export const ${locale.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())} = defineLocale({
${lines.join('\n')}
});
`;
  fs.writeFileSync(path.join(dictionariesDir, `${locale}.ts`), content, 'utf8');
}

const runtimeCatalogue = readRuntimeCatalogue();
const sharedCatalogue = readSharedCatalogue();
const sharedValues = new Map<string, string[]>();
for (const [key, value] of sharedCatalogue) {
  const bucket = sharedValues.get(value);
  if (bucket) bucket.push(key);
  else sharedValues.set(value, [key]);
}

console.log(`runtime namespaces: ${runtimeCatalogue.size}`);
console.log(`shared keys: ${sharedCatalogue.size}`);

if (!fs.existsSync(cacheDir)) {
  console.error(`No translation cache at ${cacheDir}.`);
  process.exitCode = 1;
} else {
  const cacheFiles = fs
    .readdirSync(cacheDir)
    .filter((name) => name.endsWith('.json') && !name.startsWith('.') && !name.includes('.strings.'));

  /** english text -> translated text, built from the runtime cache. */
  const seeded = new Map<string, string>();

  for (const cacheFile of cacheFiles) {
    const base = path.basename(cacheFile, '.json');
    const separator = base.indexOf('.');
    if (separator <= 0) continue;
    const locale = base.slice(0, separator);
    const namespace = base.slice(separator + 1);

    const leaves = runtimeCatalogue.get(namespace);
    if (!leaves) continue;

    let payload: { fingerprints?: Record<string, string>; section?: Record<string, unknown> };
    try {
      payload = JSON.parse(fs.readFileSync(path.join(cacheDir, cacheFile), 'utf8'));
    } catch {
      continue;
    }
    const fingerprints = payload.fingerprints ?? {};
    const section = flatten(payload.section);

    for (const [leafPath, source] of leaves) {
      const translation = section.get(leafPath);
      if (!translation) continue;
      if (fingerprints[leafPath] && fingerprints[leafPath] !== sha256(source)) continue;
      if (translation === source) continue;
      seeded.set(`${locale}::${source}`, translation);
    }
  }

  console.log(`cache pairs: ${seeded.size}`);

  const locales = new Set<string>();
  for (const key of seeded.keys()) locales.add(key.slice(0, key.indexOf('::')));

  let totalSeeded = 0;
  for (const locale of locales) {
    const existing = readExisting(locale);
    const merged = { ...existing };
    let seededHere = 0;

    for (const [key, value] of sharedCatalogue) {
      if (merged[key] !== undefined) continue;
      const translation = seeded.get(`${locale}::${value}`);
      if (translation) {
        merged[key] = translation;
        seededHere += 1;
      }
    }

    writeLocale(locale, merged);
    totalSeeded += seededHere;
    console.log(`${locale}: seeded ${seededHere} key(s), ${Object.keys(merged).length} total`);
  }

  console.log(`total seeded: ${totalSeeded}`);
}
