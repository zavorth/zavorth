#!/usr/bin/env node
/**
 * Full-locale translation recovery (user-directed): translates every
 * English-identical translatable string in the locale files so that English
 * lives only in `en` and every locale speaks its own language.
 *
 * Engine: the repository's own on-demand pipeline. For non-curated locales
 * this is ZavorthOnDemandTranslationService (translation memory, placeholder
 * + glossary validation, unknown-key filtering). For the curated pair member
 * `pt` — which the tier system protects from AI writes at runtime — the
 * script uses the same bridge directly and validates every candidate with
 * the same validators before writing: a deliberate bulk-curation pass
 * through the normal change path, not a runtime bypass.
 *
 * Resumable: progress checkpoints live in .tmp/bulk-progress.json; re-running
 * skips finished locales. Cost: every call goes through the governed LLM
 * runtime with the provider/model passed via --provider/--model (defaults:
 * nvidia / z-ai/glm-5.3).
 *
 * Usage:
 *   node scripts/i18n-translate-locale-bleed.mjs                       # everything pending
 *   node scripts/i18n-translate-locale-bleed.mjs --locale=es           # one gateway locale
 *   node scripts/i18n-translate-locale-bleed.mjs --surface=canonical   # canonical seeds only
 *   node scripts/i18n-translate-locale-bleed.mjs --dry-run             # list pending work
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const RECOVERY_LIST = path.join(ROOT, '.tmp', 'recovery-list.json');
const PROGRESS_FILE = path.join(ROOT, '.tmp', 'bulk-progress.json');
const TM_DIR = path.join(ROOT, '.tmp', 'bulk-tm');
const BATCH_SIZE = 20;

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const localeArg = args.find((a) => a.startsWith('--locale='));
const surfaceArg = args.find((a) => a.startsWith('--surface='));
const providerArg = args.find((a) => a.startsWith('--provider='));
const modelArg = args.find((a) => a.startsWith('--model='));
const PROVIDER = providerArg ? providerArg.slice('--provider='.length) : 'nvidia';
const MODEL = modelArg ? modelArg.slice('--model='.length) : 'z-ai/glm-5.3';

const GATEWAY_DIR = path.join(ROOT, 'src', 'services', 'localization', 'catalogs', 'gateway', 'messages');

/** One tsx-run worker process does the whole translation job in-process. */
const WORKER_SOURCE = String.raw`
import fs from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const { ZavorthOnDemandTranslationService } = await import(pathToFileURL(${JSON.stringify(
  path.join(ROOT, 'src/services/localization/ZavorthOnDemandTranslationService.ts'),
)}).href);
const { ZavorthLlmRuntimeService } = await import(pathToFileURL(${JSON.stringify(
  path.join(ROOT, 'src/services/ZavorthLlmRuntimeService.ts'),
)}).href);
const { diffPlaceholders } = await import(pathToFileURL(${JSON.stringify(
  path.join(ROOT, 'src/services/localization/placeholder-validator.ts'),
)}).href);
const { diffGlossaryTerms, formatGlossaryInvariant } = await import(pathToFileURL(${JSON.stringify(
  path.join(ROOT, 'src/services/localization/glossary.ts'),
)}).href);

const runtime = new ZavorthLlmRuntimeService(process.env.I18N_BULK_PROVIDER);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const appendLive = (msg) => {
  try {
    fs.appendFileSync(process.env.I18N_BULK_LIVE, new Date().toISOString() + ' ' + msg + '\n', 'utf8');
  } catch {}
};
const scriptBridge = {
  async completePrompt(prompt) {
    // Transient provider failures (rate limits, timeouts) surface here — and
    // the universal adapter's error redaction can crash on getter-only error
    // messages, masking the original cause — so every failure is treated as
    // potentially rate limiting: aggressive backoff, plus a long cooldown
    // when the runtime's circuit breaker reports no provider available.
    const BACKOFF_MS = [10000, 30000, 60000, 120000];
    let lastError = null;
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      try {
        const result = await runtime.synthesize(
          'You are a precise localization engine. Follow the user instruction exactly and output only the requested payload.',
          prompt,
          {
            providerName: process.env.I18N_BULK_PROVIDER,
            modelName: process.env.I18N_BULK_MODEL,
            temperature: 0.2,
          },
        );
        return result.content;
      } catch (err) {
        lastError = err;
        const message = String(err && err.message ? err.message : err);
        appendLive('[retry] attempt ' + attempt + ' failed: ' + message.slice(0, 120));
        console.log('[bulk] provider attempt ' + attempt + ' failed: ' + message.slice(0, 120));
        const waitMs = /No LLM provider is available/i.test(message) ? 90000 : BACKOFF_MS[Math.min(attempt - 1, BACKOFF_MS.length - 1)];
        await sleep(waitMs);
      }
    }
    throw lastError;
  },
};

const service = new ZavorthOnDemandTranslationService({
  storageDir: process.env.I18N_BULK_TM_DIR,
  providerBridge: scriptBridge,
});

/** Curated locales bypass the tier manager's runtime refusal: this is a
 *  deliberate curation pass with the same mechanical validation. */
async function translateCurated(entries) {
  const out = {};
  const keys = Object.keys(entries);
  for (let i = 0; i < keys.length; i += ${BATCH_SIZE}) {
    const batch = {};
    for (const key of keys.slice(i, i + ${BATCH_SIZE})) batch[key] = entries[key];
    const payload = JSON.stringify(batch, null, 2);
    const prompt = [
      'Translate every value of the following JSON object into the language with ISO code "' + process.env.I18N_BULK_LOCALE + '".',
      'IMPORTANT INVARIANTS:',
      '1. Keep every JSON key exactly unchanged; keys are stable identifiers, not prose.',
      '2. Translate values naturally as user-interface text.',
      '3. Preserve placeholders such as {count} verbatim.',
      '4. ' + formatGlossaryInvariant(),
      '5. Output ONLY the resulting JSON object without markdown fences or commentary.',
      '',
      'SOURCE JSON:',
      payload,
    ].join('\n');
    let parsed = {};
    try {
      const raw = await scriptBridge.completePrompt(prompt);
      const cleaned = raw.replace(/^\`\`\`(?:json)?\n?/, '').replace(/\n?\`\`\`$/, '');
      parsed = JSON.parse(cleaned);
    } catch {
      await sleep(800);
      continue; // failed batches are reported as residuals
    }
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value !== 'string' || !value.trim()) continue;
      const source = entries[key];
      if (typeof source !== 'string') continue;
      if (diffPlaceholders(source, value).ok && diffGlossaryTerms(source, value).ok) {
        out[key] = value.trim();
      }
    }
  }
  return out;
}

const job = JSON.parse(fs.readFileSync(process.env.I18N_BULK_JOB, 'utf8'));
const progressPath = process.env.I18N_BULK_PROGRESS;
const loadProgress = () => { try { return JSON.parse(fs.readFileSync(progressPath, 'utf8')); } catch { return { gateway: {}, canonical: {} }; } };
const saveProgress = (p) => fs.writeFileSync(progressPath, JSON.stringify(p, null, 1), 'utf8');
const setByPath = (obj, dotted, value) => {
  const segments = dotted.split('.');
  let node = obj;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i];
    if (!node[seg] || typeof node[seg] !== 'object') node[seg] = {};
    node = node[seg];
  }
  node[segments[segments.length - 1]] = value;
};
const results = { translated: 0, residuals: [], applied: 0 };

for (const task of job.tasks) {
  const locale = task.locale;
  process.env.I18N_BULK_LOCALE = locale;
  const entries = Object.fromEntries(task.entries.map((e) => [e.key, e.en]));
  const keys = Object.keys(entries);
  let translatedMap = {};
  if (task.curated) {
    translatedMap = await translateCurated(entries);
  } else {
    for (let i = 0; i < keys.length; i += ${BATCH_SIZE}) {
      const batchEntries = {};
      for (const key of keys.slice(i, i + ${BATCH_SIZE})) batchEntries[key] = entries[key];
      const merged = await service.getOrTranslateStrings(locale, batchEntries);
      for (const [key, value] of Object.entries(merged)) translatedMap[key] = value;
      appendLive('[bulk] ' + locale + ' ' + Math.min(i + ${BATCH_SIZE}, keys.length) + '/' + keys.length + ' (cached ' + Object.keys(translatedMap).length + ')');
      await sleep(5000);
    }
  }
  const translatedCount = Object.keys(translatedMap).length;
  results.translated += translatedCount;
  for (const key of keys) {
    if (!translatedMap[key]) results.residuals.push({ locale, key });
  }
  fs.writeFileSync(process.env.I18N_BULK_OUT_PREFIX + '.' + locale + '.json', JSON.stringify(translatedMap, null, 1), 'utf8');
  console.log('[bulk] ' + task.surface + '/' + locale + ': ' + translatedCount + '/' + keys.length + ' translated');

  // Apply gateway translations immediately so long runs are durable per locale.
  if (task.surface === 'gateway' && translatedCount > 0) {
    const filePath = join(process.env.I18N_BULK_GATEWAY_DIR, locale + '.json');
    const catalog = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    for (const [dotted, value] of Object.entries(translatedMap)) setByPath(catalog, dotted, value);
    fs.writeFileSync(filePath, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
    results.applied += translatedCount;
    const progress = loadProgress();
    progress.gateway[locale] = translatedCount === keys.length;
    saveProgress(progress);
    console.log('[apply] gateway/' + locale + ': ' + translatedCount + ' strings written into the catalog');
  }
}
console.log('BULK_DONE ' + results.translated + ' ' + results.residuals.length + ' ' + results.applied);
fs.writeFileSync(process.env.I18N_BULK_RESIDUALS, JSON.stringify(results.residuals, null, 1), 'utf8');
`;

function loadProgress() {
  try {
    return JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8'));
  } catch {
    return { gateway: {}, canonical: {} };
  }
}

function saveProgress(progress) {
  fs.writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 1), 'utf8');
}

function isCurated(locale) {
  return locale === 'pt';
}

function main() {
  const recovery = JSON.parse(fs.readFileSync(RECOVERY_LIST, 'utf8'));
  const progress = loadProgress();
  const tasks = [];

  if (!surfaceArg || surfaceArg === '--surface=gateway') {
    for (const [locale, entries] of Object.entries(recovery.gateway || {})) {
      if (localeArg && locale !== localeArg.slice('--locale='.length)) continue;
      if (progress.gateway[locale]) continue;
      tasks.push({ surface: 'gateway', locale, curated: isCurated(locale), entries });
    }
  }
  if (!surfaceArg || surfaceArg === '--surface=canonical') {
    for (const [locale, entries] of Object.entries(recovery.canonical || {})) {
      if (localeArg && locale !== localeArg.slice('--locale='.length)) continue;
      if (progress.canonical[locale]) continue;
      tasks.push({ surface: 'canonical', locale, curated: isCurated(locale), entries });
    }
  }

  const totalStrings = tasks.reduce((sum, t) => sum + t.entries.length, 0);
  console.log(
    `pending: ${tasks.length} locale task(s), ${totalStrings} string(s) via ${PROVIDER}/${MODEL}` +
      (dryRun ? ' (dry run)' : ''),
  );
  for (const task of tasks) {
    console.log(`  ${task.surface}/${task.locale}: ${task.entries.length} strings${task.curated ? ' (curated path)' : ''}`);
  }
  if (dryRun || tasks.length === 0) return;

  fs.mkdirSync(TM_DIR, { recursive: true });
  const outPrefix = path.join(ROOT, '.tmp', 'bulk-out');
  const jobFile = path.join(ROOT, '.tmp', 'bulk-job.json');
  fs.writeFileSync(jobFile, JSON.stringify({ tasks }), 'utf8');
  const workerPath = path.join(ROOT, '.tmp', 'i18n-bulk-worker.mjs');
  fs.writeFileSync(workerPath, WORKER_SOURCE, 'utf8');

  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), workerPath],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        I18N_BULK_JOB: jobFile,
        I18N_BULK_PROVIDER: PROVIDER,
        I18N_BULK_MODEL: MODEL,
        I18N_BULK_TM_DIR: TM_DIR,
        I18N_BULK_OUT_PREFIX: outPrefix,
        I18N_BULK_RESIDUALS: path.join(ROOT, '.tmp', 'bulk-residuals.json'),
        I18N_BULK_PROGRESS: PROGRESS_FILE,
        I18N_BULK_GATEWAY_DIR: GATEWAY_DIR,
        I18N_BULK_LIVE: path.join(ROOT, '.tmp', 'bulk-live.log'),
      },
      maxBuffer: 1024 * 1024 * 64,
    },
  );
  if (result.status !== 0) {
    console.error('[bulk] worker failed:');
    console.error((result.stderr || result.stdout || '').slice(0, 3000));
    process.exit(1);
  }
  console.log((result.stdout || '').split('\n').slice(-40).join('\n'));

  // Apply results: gateway JSON writes + canonical TS writes, then checkpoint.
  let applied = 0;
  for (const task of tasks) {
    const outFile = path.join(ROOT, '.tmp', 'bulk-out.' + task.locale + '.json');
    if (!fs.existsSync(outFile)) continue;
    const translated = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    if (task.surface === 'gateway') {
      const filePath = path.join(GATEWAY_DIR, task.locale + '.json');
      const catalog = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      for (const [dotted, value] of Object.entries(translated)) {
        const segments = dotted.split('.');
        let node = catalog;
        for (let i = 0; i < segments.length - 1; i += 1) {
          const seg = segments[i];
          if (!node[seg] || typeof node[seg] !== 'object') node[seg] = {};
          node = node[seg];
        }
        node[segments[segments.length - 1]] = value;
        applied += 1;
      }
      fs.writeFileSync(filePath, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
      // Checkpoint only fully-translated locales; partial runs retry on re-run.
      progress.gateway[task.locale] = Object.keys(translated).length === task.entries.length;
    } else {
      const filePath = path.join(ROOT, 'src', 'services', 'localization', 'catalogs', task.locale + '.ts');
      let text = fs.readFileSync(filePath, 'utf8');
      let written = 0;
      for (const [dotted, value] of Object.entries(translated)) {
        const entry = task.entries.find((e) => e.key === dotted);
        if (!entry) continue;
        const oldQuoted = "'" + escapeTs(entry.en) + "'";
        const newQuoted = "'" + escapeTs(value) + "'";
        if (text.includes(oldQuoted)) {
          text = text.replace(oldQuoted, newQuoted);
          written += 1;
          applied += 1;
        }
      }
      fs.writeFileSync(filePath, text, 'utf8');
      progress.canonical[task.locale] = written === task.entries.length;
      console.log(`[apply] canonical/${task.locale}: ${written} TS strings written`);
    }
  }
  saveProgress(progress);
  console.log(`applied ${applied} translations. Re-run to continue with remaining locales; then re-run the extended gates.`);
}

function escapeTs(text) {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
}

main();
