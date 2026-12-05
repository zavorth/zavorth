/**
 * @file scripts/zavorth-i18n-fill.ts
 *
 * Fills the locale catalogues of the design system through a translation
 * engine.
 *
 * The English catalogue is the source of truth. Every locale catalogue that
 * the product ships may be incomplete, because a missing translation must
 * never block a release — but the gap has to be closed, not merely measured.
 * This script closes it.
 *
 * Two engines are supported, and both answer to the same contract:
 *
 *   product      the governed runtime of the product: ZavorthLlmTranslationBridge
 *                through the provider control plane, with the safety tier
 *                policy of the product deciding what may be written where.
 *                Used by default.
 *
 *   compatible   any OpenAI-compatible chat endpoint. Chosen when
 *                ZAVORTH_I18N_BASE_URL is set. Used for bulk work, where the
 *                governed route would spend the operator's own quota.
 *
 * Both engines are held to the same acceptance gate: a translation is only
 * written when it carries every placeholder of its source and loses no sacred
 * term of the glossary.
 *
 * Usage:
 *   npx tsx scripts/zavorth-i18n-fill.ts                  # every locale with a gap
 *   npx tsx scripts/zavorth-i18n-fill.ts --locale=bn      # one locale
 *   npx tsx scripts/zavorth-i18n-fill.ts --dry-run        # report the gap, write nothing
 *   npx tsx scripts/zavorth-i18n-fill.ts --concurrency=4  # how many locales at a time
 *   npx tsx scripts/zavorth-i18n-fill.ts --json           # machine-readable report
 *
 * Environment (only for the compatible engine):
 *   ZAVORTH_I18N_BASE_URL    e.g. https://integrate.api.nvidia.com/v1
 *   ZAVORTH_I18N_API_KEY     the credential of that endpoint
 *   ZAVORTH_I18N_MODEL       the model id of that endpoint
 *
 * Exit codes:
 *   0 = every requested locale is complete
 *   1 = a locale still has a gap, or the engine refused the work
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZavorthOnDemandTranslationService } from '../src/i18n/localization/ZavorthOnDemandTranslationService.js';
import { ZavorthLlmTranslationBridge } from '../src/i18n/localization/ZavorthLlmTranslationBridge.js';
import { TranslationMemory } from '../src/i18n/localization/translation-memory.js';
import { TranslationCoverageCollector } from '../src/i18n/localization/coverage-metrics.js';
import { diffPlaceholders } from '../src/i18n/localization/placeholder-validator.js';
import { diffGlossaryTerms, formatGlossaryInvariant } from '../src/i18n/localization/glossary.js';
import {
  createTranslationUnit,
  isAmbiguousLabel,
} from '../src/i18n/localization/translation-unit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

const CATALOGUE_PATH = path.join(projectRoot, 'packages/zavorth-ui/src/i18n/catalog.ts');
const DICTIONARIES_DIR = path.join(projectRoot, 'packages/zavorth-ui/src/i18n/dictionaries');

/** Locales that carry the authorial source text; machine text never enters them. */
const SOURCE_LOCALES = new Set(['en']);

/** How many entries one request carries. */
const CHUNK_SIZE = 40;

/** How many times a request is repeated when the endpoint asks for patience. */
const RETRIES = 6;

/** How long the script waits before the first repetition. */
const BACKOFF_MS = 10_000;

/** How long one request may take before the endpoint is considered unreachable. */
const REQUEST_TIMEOUT_MS = 300_000;

/**
 * How many tokens one request may answer with.
 *
 * The endpoint turns a request down when it reserves too much room: a
 * reservation of sixteen thousand tokens is refused where four thousand are
 * answered without complaint. A chunk of twenty entries answers in about a
 * thousand tokens, and a chunk that needs more is halved and asked again.
 */
const MAX_TOKENS = 4096;

/**
 * A refusal by the endpoint.
 *
 * A refusal is not a chunk that is too large, so it is never halved: the
 * endpoint turned the whole request down, and half of it would be turned
 * down too.
 */
class EngineRefusalError extends Error {}

const options = {
  locales: [] as string[],
  dryRun: false,
  json: false,
  concurrency: 2,
  bleed: false,
};

for (const argument of process.argv.slice(2)) {
  if (argument === '--dry-run') options.dryRun = true;
  else if (argument === '--json') options.json = true;
  else if (argument === '--bleed') options.bleed = true;
  else if (argument.startsWith('--locale=')) options.locales.push(argument.slice('--locale='.length).trim());
  else if (argument.startsWith('--concurrency=')) {
    const parsed = Number(argument.slice('--concurrency='.length));
    if (Number.isFinite(parsed) && parsed > 0) options.concurrency = Math.floor(parsed);
  } else if (argument === '--help' || argument === '-h') {
    console.log(
      'npx tsx scripts/zavorth-i18n-fill.ts [--locale=xx] [--dry-run] [--json] [--concurrency=N] [--bleed]',
    );
    process.exit(0);
  }
}

/**
 * A translation engine.
 *
 * The contract is deliberately narrow: given a locale and a set of English
 * entries, it answers with the translations it produced. The acceptance gate
 * lives outside, so every engine is held to the same rule.
 *
 * The engine reports the entries it produced as it produces them, so a long
 * run keeps the work it has already done when a later request fails.
 */
interface TranslationEngine {
  /** Name of the engine, for the report. */
  readonly name: string;
  /**
   * Translates the entries into the locale.
   *
   * @param locale - The locale to translate into.
   * @param entries - The English entries, keyed by their catalogue key.
   * @param onPartial - Called with every answer, as it arrives.
   */
  translate(
    locale: string,
    entries: Record<string, string>,
    onPartial?: (answer: Record<string, string>) => void,
  ): Promise<Record<string, string>>;
}

/** The governed runtime of the product. */
class ProductEngine implements TranslationEngine {
  public readonly name = 'product';

  public async translate(
    locale: string,
    entries: Record<string, string>,
    onPartial?: (answer: Record<string, string>) => void,
  ): Promise<Record<string, string>> {
    const service = new ZavorthOnDemandTranslationService({
      providerBridge: new ZavorthLlmTranslationBridge(),
      translationMemory: new TranslationMemory(),
      coverageCollector: new TranslationCoverageCollector(),
    });
    const answer = await service.getOrTranslateStrings(locale, entries);
    // The engine answers with everything it holds for the locale, including
    // the entries of other surfaces. Only the entries this run asked for
    // belong in the catalogue of the design system.
    const scoped: Record<string, string> = {};
    for (const key of Object.keys(entries)) {
      const value = answer[key];
      if (typeof value === 'string') scoped[key] = value;
    }
    onPartial?.(scoped);
    return scoped;
  }
}

/** Any OpenAI-compatible chat endpoint. */
class CompatibleEngine implements TranslationEngine {
  public readonly name: string;

  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly model: string;

  public constructor(baseUrl: string, apiKey: string, model: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiKey = apiKey;
    this.model = model;
    this.name = `compatible:${model}`;
  }

  public async translate(
    locale: string,
    entries: Record<string, string>,
    onPartial?: (answer: Record<string, string>) => void,
  ): Promise<Record<string, string>> {
    const keys = Object.keys(entries);
    const translations: Record<string, string> = {};

    for (let index = 0; index < keys.length; index += CHUNK_SIZE) {
      const chunk = keys.slice(index, index + CHUNK_SIZE);
      const payload: Record<string, string> = {};
      for (const key of chunk) payload[key] = entries[key] ?? '';

      const answer = await this.translateChunk(locale, payload);
      for (const [key, value] of Object.entries(answer)) {
        translations[key] = value;
      }
      onPartial?.(answer);
    }

    return translations;
  }

  /**
   * Translates one chunk, and halves it when the engine does not answer with
   * a readable payload.
   *
   * A model that runs out of room, or that wraps its answer in prose, fails
   * the whole chunk. Halving it keeps the work moving: the smaller chunk
   * fits where the larger one did not.
   *
   * A refusal is not a chunk that is too large, so it is not halved: the
   * endpoint turned the whole request down, and half of it would be turned
   * down too.
   */
  private async translateChunk(
    locale: string,
    payload: Record<string, string>,
  ): Promise<Record<string, string>> {
    try {
      return await this.complete(locale, payload);
    } catch (error) {
      if (error instanceof EngineRefusalError) throw error;

      const keys = Object.keys(payload);
      if (keys.length <= 4) throw error;

      const middle = Math.ceil(keys.length / 2);
      const head: Record<string, string> = {};
      const tail: Record<string, string> = {};
      for (const [index, key] of keys.entries()) {
        (index < middle ? head : tail)[key] = payload[key] ?? '';
      }

      const headAnswer = await this.translateChunk(locale, head);
      const tailAnswer = await this.translateChunk(locale, tail);
      return { ...headAnswer, ...tailAnswer };
    }
  }

  private async complete(locale: string, payload: Record<string, string>): Promise<Record<string, string>> {
    const response = await this.request(locale, payload).catch((error: unknown) => {
      if (error instanceof EngineRefusalError) throw error;
      const cause = (error as { cause?: { code?: string; message?: string } }).cause;
      throw new Error(
        `The endpoint could not be reached: ${(error as Error).message}` +
          (cause ? ` (${cause.code ?? ''} ${cause.message ?? ''})` : ''),
      );
    });

    if (!response.ok) {
      const body = (await response.text()).slice(0, 300);
      throw new EngineRefusalError(`The endpoint refused the request with ${response.status}: ${body}`);
    }

    const body = (await response.json()) as {
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
    };
    const choice = body.choices?.[0];
    const content = choice?.message?.content ?? '';
    if (choice?.finish_reason === 'length') {
      throw new Error('The endpoint ran out of room before it finished the answer.');
    }
    return this.parseJson(content);
  }

  /**
   * Sends one request and waits for the endpoint when it asks for patience.
   *
   * A busy endpoint is not a failed endpoint: the work is worth repeating
   * after the pause it asks for. The repetition grows, because the longer the
   * queue, the longer the wait.
   */
  private async request(locale: string, payload: Record<string, string>): Promise<Response> {
    const prompt = this.buildPrompt(locale, payload);
    const body = JSON.stringify({
      model: this.model,
      temperature: 0.2,
      max_tokens: MAX_TOKENS,
      messages: [
        {
          role: 'system',
          content: 'You are a precise localization engine. Follow the instruction exactly and output only the requested payload.',
        },
        { role: 'user', content: prompt },
      ],
    });

    for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.apiKey}`,
        },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (response.status !== 429 && response.status !== 500 && response.status !== 502 && response.status !== 503 && response.status !== 504) {
        return response;
      }

      const wait = BACKOFF_MS * 2 ** attempt;
      if (!options.json) {
        console.log(`[i18n:fill] ${locale} asked for patience; waiting ${Math.round(wait / 1000)}s`);
      }
      await new Promise((resolve) => setTimeout(resolve, wait));
    }

    throw new EngineRefusalError(`The endpoint kept refusing the request with ${429} after ${RETRIES} attempts.`);
  }

  /** Builds the instruction the model answers with. */
  private buildPrompt(locale: string, payload: Record<string, string>): string {
    return [
      `Translate every value of the following JSON object into the language with ISO code "${locale}".`,
      'The keys are stable identifiers: keep every key exactly unchanged.',
      'Translate only the natural-language prose. Keep placeholders such as {count} verbatim.',
      `Write the way a native speaker of that language writes in an application: short, plain, idiomatic user-interface copy.`,
      'Use the voice of a product interface: neutral labels and statements. Do not address the operator in the second person unless the English source does.',
      `The theme palette names are product labels and must stay exactly as they are:`,
      'Zavorth, Obsidian Velvet, Classic, GitHub, Catppuccin, Everforest, Solarized, Classic Alt, Midnight, Ember,',
      'Mono, Cyberpunk, Slate, Nord, Tokyo Night, Dracula, Rosé Pine, Gruvbox, Vesper, Synthwave \'84, Abyss,',
      'Aura Sunset, Monokai Pro.',
      formatGlossaryInvariant(),
      'Output ONLY the resulting JSON object, without markdown fences or commentary.',
      '',
      'SOURCE JSON:',
      JSON.stringify(payload, null, 2),
    ].join('\n');
  }

  /** Reads the JSON the model answered with, fences and all. */
  private parseJson(content: string): Record<string, string> {
    const unfenced = content.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) {
      throw new Error('The endpoint did not answer with a JSON object.');
    }
    const parsed = JSON.parse(unfenced.slice(start, end + 1)) as Record<string, unknown>;
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string') clean[key] = value;
    }
    return clean;
  }
}

/** The engine the run uses, chosen by the environment. */
function createEngine(): TranslationEngine {
  const baseUrl = process.env.ZAVORTH_I18N_BASE_URL?.trim();
  const apiKey = process.env.ZAVORTH_I18N_API_KEY?.trim();
  const model = process.env.ZAVORTH_I18N_MODEL?.trim();
  if (baseUrl && apiKey && model) {
    return new CompatibleEngine(baseUrl, apiKey, model);
  }
  return new ProductEngine();
}

/**
 * A catalogue, parsed into the pieces a rewrite needs.
 *
 * The catalogues are plain object literals with one entry per line. The
 * parser keeps the lines that introduce an entry — a comment that belongs to
 * it stays with it — so a rewrite never drops a line the file carried.
 */
interface ParsedCatalogue {
  /** The line ending the file uses. */
  readonly newline: string;
  /** The lines before the first entry. */
  readonly header: string[];
  /** The entries of the file, each with the lines that introduce it. */
  readonly blocks: CatalogueBlock[];
  /** The lines after the last entry. */
  readonly footer: string[];
  /** The value of every entry, keyed by its catalogue key. */
  readonly values: Map<string, string>;
  /** The keys in the order the file carries them. */
  readonly order: string[];
}

/** An entry of a catalogue, with the lines that introduce it. */
interface CatalogueBlock {
  readonly key: string;
  readonly lines: string[];
}

/** One entry of a catalogue, as a key and its value. */
interface SourceEntry {
  readonly key: string;
  readonly value: string;
}

/**
 * Reads the entries of a catalogue.
 *
 * An entry may carry its value on the line of its key or on the line after
 * it; both forms are read, because the source catalogue uses both.
 */
function readEntries(content: string): SourceEntry[] {
  const pattern = /^[ \t]*'([^']+)'\s*:\s*(?:'((?:[^'\\]|\\.)*)'|\r?\n[ \t]*'((?:[^'\\]|\\.)*)')/gm;
  const entries: SourceEntry[] = [];
  let match = pattern.exec(content);
  while (match) {
    entries.push({ key: match[1], value: decodeLiteral(match[2] ?? match[3] ?? '') });
    match = pattern.exec(content);
  }
  return entries;
}

/** Turns a string literal into the text it carries. */
function decodeLiteral(literal: string): string {
  return literal.replace(/\\(.)/g, '$1');
}

function parseCatalogue(file: string): ParsedCatalogue {
  const content = fs.readFileSync(file, 'utf8');
  const newline = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  const blocks: CatalogueBlock[] = [];
  const values = new Map<string, string>();
  const order: string[] = [];
  let pending: string[] = [];
  let header: string[] = [];

  for (const line of lines) {
    const match = /^\s*'([^']+)'\s*:\s*'((?:[^'\\]|\\.)*)'\s*,?\s*$/.exec(line);
    if (!match) {
      pending.push(line);
      continue;
    }

    const key = match[1];
    if (blocks.length === 0) {
      // Everything before the first entry opens the catalogue.
      header = pending;
      pending = [];
    }

    blocks.push({ key, lines: [...pending, line] });
    pending = [];
    values.set(key, decodeLiteral(match[2]));
    order.push(key);
  }

  return { newline, header, blocks, footer: pending, values, order };
}

/** Renders a value as the TypeScript string literal the catalogue uses. */
function toLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Whether a catalogue entry is a palette name.
 *
 * The names of the palettes are product labels, and a label that changes with
 * the language is a label the operator cannot find. A name is therefore not
 * prose: it is carried over from the source, and the engine is never asked
 * about it. The description of a palette is prose, and it is translated.
 */
function isPaletteName(key: string): boolean {
  return key.startsWith('theme.skin.') && !key.endsWith('.description');
}

/**
 * Keys that name a device, a unit, or a technical preset. They are labels, not
 * prose: the target language often spells them exactly as the source does, and
 * a "translation" would make the control harder to recognize.
 */
function isTechnicalLabel(key: string, value: string): boolean {
  if (isPaletteName(key)) return true;
  if (key.startsWith('viewport.') || key.startsWith('workspace.viewport.')) return true;
  if (key.startsWith('codex.customize.time')) return true;
  if (/^~\d+\s*min$/u.test(value)) return true;
  return false;
}

/**
 * Single-word labels that are still prose in their context. The ambiguity
 * heuristic protects generic labels such as "Chat" or "Status"; these keys are
 * known to need a translation.
 */
const FORCED_TRANSLATION_KEYS = new Set([
  'settings.general.interfaceMode.simple',
  'settings.general.interfaceMode.advanced',
]);

/**
 * Strips the quotation marks an engine wrapped a phrase in.
 *
 * A quote that belongs to the sentence is punctuation; a quote that opens or
 * closes the whole value is the engine quoting its own output. The second is
 * noise in a user-interface string.
 */
function stripWrappingQuotes(text: string): string {
  return text.replace(/^[\s'"«“]+/, '').replace(/[\s'"»”]+$/, '').trim();
}

/**
 * Puts the palette names back the way the source spells them.
 *
 * A locale that was filled before the rule existed carries a translated name;
 * the rule is an invariant of the catalogue, so every run restores it. The
 * value copied here is the source's own text — no machine translation is
 * involved, which is why this runs for every locale with a builtin catalog.
 *
 * The description of a palette is prose, and it is repaired under one rule:
 * it names the palette exactly when the source names it, and then it spells
 * the name exactly as the source spells it. The label the operator reads in
 * the picker and the label the operator reads in the description are one
 * label.
 */
function restorePaletteNames(
  parsed: ParsedCatalogue,
  catalogue: ReadonlyMap<string, string>,
): number {
  let restored = 0;

  const labelOf = (descriptionKey: string): string | undefined => {
    const id = descriptionKey.slice('theme.skin.'.length, -'.description'.length);
    return catalogue.get(`theme.skin.${id}`);
  };

  const write = (block: CatalogueBlock, value: string): void => {
    const literal = `'${toLiteral(value)}'`;
    const lastLine = block.lines.length - 1;
    block.lines[lastLine] = `  '${block.key}': ${literal},`;
    parsed.values.set(block.key, value);
  };

  for (const block of parsed.blocks) {
    if (!isPaletteName(block.key)) continue;
    const source = catalogue.get(block.key);
    if (source === undefined) continue;
    if (parsed.values.get(block.key) === source) continue;
    write(block, source);
    restored += 1;
  }

  for (const block of parsed.blocks) {
    if (!block.key.startsWith('theme.skin.') || !block.key.endsWith('.description')) continue;
    const label = labelOf(block.key);
    const sourceDescription = catalogue.get(block.key);
    if (label === undefined || sourceDescription === undefined) continue;

    const sourceNamesThePalette = sourceDescription.includes(label);

    const current = parsed.values.get(block.key);
    if (current === undefined) continue;

    const cleaned = stripWrappingQuotes(current);
    const separator = /[:：]/u.exec(cleaned);
    const tail = stripWrappingQuotes(
      separator ? cleaned.slice(separator.index + separator[0].length) : cleaned,
    );

    if (sourceNamesThePalette) {
      if (!cleaned.includes(label)) {
        write(block, `${label}: ${tail}`);
        restored += 1;
        continue;
      }
      if (cleaned !== current) {
        write(block, cleaned);
        restored += 1;
      }
      continue;
    }

    // The source does not name the palette, so the translation must not name
    // it either: the label belongs to the picker, not to the prose.
    if (cleaned.startsWith(label)) {
      write(block, tail);
      restored += 1;
      continue;
    }
    if (cleaned !== current) {
      write(block, cleaned);
      restored += 1;
    }
  }

  return restored;
}

/**
 * Writes a catalogue back, with its entries in the order of the source.
 *
 * The entries of the English catalogue decide the order: a locale catalogue
 * is the same catalogue in another language, and a reader compares them
 * side by side. A key the English catalogue does not carry keeps the place
 * it had.
 */
function writeCatalogue(
  file: string,
  parsed: ParsedCatalogue,
  sourceOrder: readonly string[],
): void {
  const indexOf = new Map(sourceOrder.map((key, index) => [key, index]));
  const blocks = [...parsed.blocks].sort(
    (left, right) =>
      (indexOf.get(left.key) ?? Number.MAX_SAFE_INTEGER) -
      (indexOf.get(right.key) ?? Number.MAX_SAFE_INTEGER),
  );

  const lines = [
    ...parsed.header,
    ...blocks.flatMap((block) => block.lines),
    ...parsed.footer,
  ];
  fs.writeFileSync(file, lines.join(parsed.newline), 'utf8');
}

interface LocaleResult {
  readonly locale: string;
  readonly before: number;
  readonly after: number;
  readonly added: number;
  readonly stillMissing: number;
  readonly refused: boolean;
  readonly error?: string;
}

/**
 * Replaces the entry line of a catalogue block, or appends a new block.
 *
 * A bleed run rewrites entries that already exist. Pushing a second block with
 * the same key would produce a duplicate property and an invalid catalogue, so
 * the existing block is updated in place and the comment lines that introduce
 * it are preserved.
 */
function upsertBlock(parsed: ParsedCatalogue, key: string, line: string): void {
  const index = parsed.blocks.findIndex((block) => block.key === key);
  if (index === -1) {
    parsed.blocks.push({ key, lines: [line] });
    return;
  }
  const block = parsed.blocks[index];
  const lines = [...block.lines];
  lines[lines.length - 1] = line;
  parsed.blocks[index] = { key, lines };
}

async function fillLocale(
  locale: string,
  catalogue: ReadonlyMap<string, string>,
  sourceOrder: readonly string[],
  engine: TranslationEngine,
): Promise<LocaleResult> {
  const file = path.join(DICTIONARIES_DIR, `${locale}.ts`);
  const parsed = parseCatalogue(file);
  const existing = parsed.values;

  // The palette names are restored before anything else: a label that drifted
  // is a defect in the catalogue, not a gap to ask the engine about.
  const restored = SOURCE_LOCALES.has(locale) ? 0 : restorePaletteNames(parsed, catalogue);
  if (restored > 0 && !options.dryRun) writeCatalogue(file, parsed, sourceOrder);

  const missing = new Map<string, string>();
  for (const [key, value] of catalogue) {
    const current = existing.get(key);
    if (current === undefined) {
      missing.set(key, value);
      continue;
    }
    if (!options.bleed || current !== value) continue;
    if (isTechnicalLabel(key, value)) continue;
    const unit = createTranslationUnit(value, { key });
    if (unit.kind === 'invariant') continue;
    if (isAmbiguousLabel(unit) && !FORCED_TRANSLATION_KEYS.has(key)) continue;
    missing.set(key, value);
  }

  if (missing.size === 0) {
    return {
      locale,
      before: existing.size,
      after: parsed.values.size,
      added: 0,
      stillMissing: 0,
      refused: false,
    };
  }

  if (SOURCE_LOCALES.has(locale)) {
    // English is the source of truth and carries no catalogue of its own: the
    // catalogue itself is its translation.
    return {
      locale,
      before: catalogue.size,
      after: catalogue.size,
      added: 0,
      stillMissing: 0,
      refused: false,
    };
  }

  if (SOURCE_LOCALES.has(locale)) {
    return {
      locale,
      before: existing.size,
      after: existing.size,
      added: 0,
      stillMissing: missing.size,
      refused: true,
      error: 'the locale is the authorial source; machine text never enters it',
    };
  }

  const accepted = new Map<string, string>();
  const rejected: string[] = [];

  /**
   * The names of the palettes are product labels, and a label that changes
   * with the language is a label the operator cannot find.
   *
   * A name is therefore not prose: it is carried over from the source, and
   * the engine is never asked about it. The description of a palette is
   * prose, and it is translated.
   */
  const labels = new Map<string, string>();
  const prose = new Map<string, string>();
  for (const [key, value] of missing) {
    (isPaletteName(key) ? labels : prose).set(key, value);
  }

  if (options.dryRun) {
    // A dry run reports the gap and asks the engine nothing: the check has
    // to answer without a network and without a quota.
    return {
      locale,
      before: existing.size,
      after: existing.size,
      added: 0,
      stillMissing: missing.size,
      refused: false,
    };
  }

  if (labels.size > 0) {
    for (const [key, value] of labels) {
      upsertBlock(parsed, key, `  '${key}': '${toLiteral(value)}',`);
      parsed.values.set(key, value);
      accepted.set(key, value);
    }
    writeCatalogue(file, parsed, sourceOrder);
  }

  /**
   * Accepts the entries of one answer and writes them.
   *
   * The answer is written as it arrives: a request that fails three hundred
   * entries later does not take the two hundred and ninety-nine that already
   * answered with it.
   */
  const accept = (answer: Readonly<Record<string, string>>): void => {
    const fresh = new Map<string, string>();
    for (const [key, source] of prose) {
      if (accepted.has(key) || !(key in answer)) continue;
      const value = answer[key];
      if (typeof value !== 'string' || value.trim() === '') {
        rejected.push(key);
        continue;
      }
      // A key that was absent is being added for the first time. An answer that
      // matches the source is still a complete entry, and the English fallback
      // would render exactly the same text. A key that already existed with the
      // English value is bleed: there, an identical answer is not a translation.
      const wasMissing = !existing.has(key);
      if (options.bleed && !wasMissing && value.trim() === source.trim()) {
        rejected.push(key);
        continue;
      }
      const placeholders = diffPlaceholders(source, value);
      const glossary = diffGlossaryTerms(source, value);
      if (!placeholders.ok || !glossary.ok) {
        rejected.push(key);
        continue;
      }
      fresh.set(key, value);
      accepted.set(key, value);
    }
    if (!options.dryRun && fresh.size > 0) {
      for (const [key, value] of fresh) {
        const literal = `'${toLiteral(value.replace(/\r?\n/g, ' ').trim())}'`;
        upsertBlock(parsed, key, `  '${key}': ${literal},`);
        parsed.values.set(key, value);
      }
      writeCatalogue(file, parsed, sourceOrder);
    }
  };

  try {
    await engine.translate(locale, Object.fromEntries(prose), accept);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const written = options.dryRun ? existing.size : parsed.values.size;
    return {
      locale,
      before: existing.size,
      after: written,
      added: accepted.size,
      stillMissing: missing.size - accepted.size,
      refused: false,
      error: message,
    };
  }

  const written = options.dryRun ? existing.size : parsed.values.size;
  return {
    locale,
    before: existing.size,
    after: written,
    added: accepted.size,
    stillMissing: missing.size - accepted.size,
    refused: false,
    ...(rejected.length > 0 ? { error: `rejected ${rejected.length}: ${rejected.slice(0, 5).join(', ')}` } : {}),
  };
}

async function main(): Promise<void> {
  const sourceEntries = readEntries(fs.readFileSync(CATALOGUE_PATH, 'utf8'));
  const catalogue = new Map(sourceEntries.map((entry) => [entry.key, entry.value]));
  const sourceOrder = sourceEntries.map((entry) => entry.key);
  const engine = createEngine();
  const files = fs
    .readdirSync(DICTIONARIES_DIR)
    .filter((name) => name.endsWith('.ts') && name !== 'index.ts')
    .map((name) => path.basename(name, '.ts'))
    .sort();

  const requested = options.locales.length > 0 ? options.locales : files;
  const unknown = requested.filter((locale) => !files.includes(locale));
  if (unknown.length > 0) {
    console.error(`Unknown locale(s): ${unknown.join(', ')}`);
    process.exit(1);
  }

  if (!options.json) {
    console.log(`[i18n:fill] engine: ${engine.name}`);
  }

  const results: LocaleResult[] = [];
  const queue = [...requested];
  const workers: Promise<void>[] = [];

  const runWorker = async (): Promise<void> => {
    for (;;) {
      const locale = queue.shift();
      if (!locale) return;
      try {
        const result = await fillLocale(locale, catalogue, sourceOrder, engine);
        results.push(result);
        if (!options.json) {
          const route = result.refused ? 'refused' : 'filled';
          console.log(
            `[i18n:fill] ${locale.padEnd(8)} ${route.padEnd(7)} ${result.before} -> ${result.after} ` +
              `(+${result.added}, still missing ${result.stillMissing})` +
              (result.error ? ` — ${result.error}` : ''),
          );
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({
          locale,
          before: 0,
          after: 0,
          added: 0,
          stillMissing: catalogue.size,
          refused: false,
          error: message,
        });
        console.error(`[i18n:fill] ${locale.padEnd(8)} failed    ${message.slice(0, 200)}`);
      }
    }
  };

  for (let index = 0; index < Math.min(options.concurrency, requested.length); index += 1) {
    workers.push(runWorker());
  }
  await Promise.all(workers);

  results.sort((a, b) => a.locale.localeCompare(b.locale));
  const incomplete = results.filter((result) => result.stillMissing > 0);

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          dryRun: options.dryRun,
          engine: engine.name,
          catalogueKeys: catalogue.size,
          locales: results.length,
          added: results.reduce((sum, result) => sum + result.added, 0),
          incomplete: incomplete.map((result) => ({
            locale: result.locale,
            stillMissing: result.stillMissing,
            refused: result.refused,
            error: result.error ?? null,
          })),
        },
        null,
        2,
      ),
    );
  } else {
    console.log('');
    console.log(
      `[i18n:fill] ${results.reduce((sum, result) => sum + result.added, 0)} entries written across ` +
        `${results.length} locales; ${incomplete.length} locale(s) still incomplete.`,
    );
  }

  // Let the HTTP pool close its sockets. Forcing process.exit here trips a
  // libuv assertion on Windows while a fetch handle is still closing.
  process.exitCode = incomplete.length > 0 ? 1 : 0;
}

void main();
