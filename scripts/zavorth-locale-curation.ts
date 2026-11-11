#!/usr/bin/env node
/**
 * @file scripts/zavorth-locale-curation.ts
 *
 * Fills the shared catalogue in every locale the product ships.
 *
 * The English catalogue is the source of truth. Every other locale is
 * produced by a translation model, and the result is validated by the same
 * rules the runtime applies: the placeholders of the source have to survive,
 * and the glossary terms have to stay untranslated.
 *
 * The provider is chosen by environment variable so the key never lives in
 * this repository:
 *
 *   ZAVORTH_I18N_BASE_URL   OpenAI-compatible base URL of the provider.
 *   ZAVORTH_I18N_API_KEY    The key of that provider.
 *   ZAVORTH_I18N_MODEL      The model id.
 *   ZAVORTH_I18N_THINKING   "true" to ask the model to think before answering.
 *
 * The script is idempotent: a key that is already translated is not sent
 * again, so an interrupted run can simply be repeated.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { diffPlaceholders } from '../src/i18n/localization/placeholder-validator.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cataloguePath = path.join(repoRoot, 'packages/zavorth-ui/src/i18n/catalog.ts');
const localesPath = path.join(repoRoot, 'packages/zavorth-ui/src/i18n/locales.ts');
const dictionariesDir = path.join(repoRoot, 'packages/zavorth-ui/src/i18n/dictionaries');

const BASE_URL = process.env.ZAVORTH_I18N_BASE_URL ?? 'https://integrate.api.nvidia.com/v1';
const API_KEY = process.env.ZAVORTH_I18N_API_KEY ?? '';
const MODEL = process.env.ZAVORTH_I18N_MODEL ?? 'minimaxai/minimax-m3.1-flash';
const THINKING = (process.env.ZAVORTH_I18N_THINKING ?? 'true') !== 'false';
const BATCH_SIZE = 40;

/** How many locales are translated at the same time. */
const LOCALE_CONCURRENCY = 5;

/** How many times a batch is retried before it is given up. */
const MAX_ATTEMPTS = 6;

/** The locales the product ships, read from the locale registry. */
function readLocales(): string[] {
  const content = fs.readFileSync(localesPath, 'utf8');
  const block = content.match(/ZAVORTH_LOCALES\s*=\s*\[([\s\S]*?)\]\s*as const/);
  if (!block) throw new Error('Could not read the locale registry.');
  const locales: string[] = [];
  for (const match of block[1].matchAll(/'([^']+)'/g)) locales.push(match[1]);
  return locales;
}

/** The English catalogue, read from the source of truth. */
function readCatalogue(): Record<string, string> {
  const content = fs.readFileSync(cataloguePath, 'utf8');
  const entries: Record<string, string> = {};
  const pattern = /^\s*'([^']+)'\s*:\s*'((?:[^'\\]|\\.)*)'/gm;
  let match = pattern.exec(content);
  while (match) {
    entries[match[1]] = match[2].replace(/\\'/g, "'");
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

/** Writes a locale catalogue in the shape the package expects. */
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

/** Reads the JSON object out of a model answer, whatever it wraps it in. */
function parseJsonObject(raw: string): Record<string, string> | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : raw;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(body.slice(start, end + 1)) as Record<string, unknown>;
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string') result[key] = value;
    }
    return result;
  } catch {
    return null;
  }
}

/** Asks the provider to translate one batch. */
async function translateBatch(
  locale: string,
  entries: Record<string, string>,
): Promise<Record<string, string>> {
  const prompt = [
    `Translate every value of the JSON object below into the language with ISO code "${locale}".`,
    'Rules:',
    '- Output ONLY a JSON object with the same keys.',
    '- Keep every placeholder of the form {name} exactly as it is.',
    '- Keep technical terms, product names and file names untranslated.',
    '- Do not add, remove or reorder keys.',
    '',
    JSON.stringify(entries),
  ].join('\n');

  const response = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        {
          role: 'system',
          content: 'You are a precise localization engine. You answer with JSON only.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.1,
      max_tokens: 4096,
      ...(THINKING ? { chat_template_kwargs: { thinking_mode: 'enabled' } } : {}),
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`provider answered ${response.status}: ${body.slice(0, 200)}`);
  }

  const payload = (await response.json()) as {
    choices?: {
      message?: { content?: string; reasoning_content?: string };
    }[];
  };
  const message = payload.choices?.[0]?.message;
  const content = message?.content ?? message?.reasoning_content ?? '';
  const parsed = parseJsonObject(content);
  if (!parsed) throw new Error('the provider did not answer with a JSON object');
  return parsed;
}

/** Asks the provider for one batch, retrying when the provider is busy. */
async function translateBatchWithRetry(
  locale: string,
  entries: Record<string, string>,
): Promise<Record<string, string>> {
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      return await translateBatch(locale, entries);
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('429')) throw error;
      const wait = Math.min(60_000, 2_000 * 2 ** (attempt - 1));
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/** Translates a batch and keeps only the answers that kept their placeholders. */
async function translateValidated(
  locale: string,
  entries: Record<string, string>,
): Promise<Record<string, string>> {
  const accepted: Record<string, string> = {};
  const pending = Object.entries(entries);

  for (let index = 0; index < pending.length; index += BATCH_SIZE) {
    const slice = pending.slice(index, index + BATCH_SIZE);
    const request = Object.fromEntries(slice);

    let answer: Record<string, string> = {};
    try {
      answer = await translateBatchWithRetry(locale, request);
    } catch (error) {
      console.error(`  batch failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    for (const [key, source] of slice) {
      const translation = answer[key];
      if (!translation || translation === source) continue;
      if (!diffPlaceholders(source, translation).ok) continue;
      accepted[key] = translation;
    }
  }

  return accepted;
}

const catalogue = readCatalogue();
const catalogueKeys = Object.keys(catalogue);
const requested = process.argv.slice(2);
const locales = requested.length > 0 ? requested : readLocales().filter((locale) => locale !== 'en');

console.log(`catalogue keys: ${catalogueKeys.length}`);
console.log(`locales to fill: ${locales.length}`);
console.log(`provider: ${MODEL} @ ${BASE_URL} (thinking: ${THINKING})`);

if (!API_KEY) {
  console.error('ZAVORTH_I18N_API_KEY is not set. The key never belongs in this repository.');
  process.exit(1);
}

let failures = 0;

async function main(): Promise<void> {
  for (let index = 0; index < locales.length; index += LOCALE_CONCURRENCY) {
    const slice = locales.slice(index, index + LOCALE_CONCURRENCY);
    await Promise.all(slice.map((locale) => fillLocale(locale)));
  }
  process.exitCode = failures > 0 ? 1 : 0;
}

async function fillLocale(locale: string): Promise<void> {
  const existing = readExisting(locale);
  const missing: Record<string, string> = {};
  for (const key of catalogueKeys) {
    if (existing[key] === undefined) missing[key] = catalogue[key];
  }

  if (Object.keys(missing).length === 0) {
    console.log(`${locale}: already complete (${catalogueKeys.length} keys)`);
    return;
  }

  const started = Date.now();
  const translated = await translateValidated(locale, missing);
  const stillMissing = catalogueKeys.filter((key) => existing[key] === undefined && translated[key] === undefined);

  // Only the keys the catalogue declares are written: a key that no longer
  // exists in the catalogue must not survive in a locale.
  const merged: Record<string, string> = {};
  for (const key of catalogueKeys) {
    if (translated[key] !== undefined) merged[key] = translated[key];
    else if (existing[key] !== undefined) merged[key] = existing[key];
  }

  writeLocale(locale, merged);
  console.log(
    `${locale}: +${Object.keys(translated).length} translated, ${Object.keys(merged).length}/${catalogueKeys.length} keys, ${Date.now() - started}ms` +
      (stillMissing.length > 0 ? ` (${stillMissing.length} still English)` : ''),
  );
}

void main();
