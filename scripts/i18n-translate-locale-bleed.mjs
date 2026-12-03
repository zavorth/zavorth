#!/usr/bin/env node
/**
 * Full-locale translation recovery (user-directed): translates every
 * English-identical translatable string in the locale files so that English
 * lives only in `en` and every locale speaks its own language.
 *
 * Engine: the repository's own on-demand pipeline. Every locale uses
 * ZavorthOnDemandTranslationService (translation memory, placeholder
 * + glossary validation, unknown-key filtering). The English source is
 * handled by the direct bridge: it is the authorial source and the runtime
 * never machine-translates it. Every candidate is validated with the same
 * validators before writing: a deliberate bulk-translation pass through the
 * normal change path, not a runtime bypass.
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

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const localeArg = args.find((a) => a.startsWith('--locale='));
const surfaceArg = args.find((a) => a.startsWith('--surface='));
const providerArg = args.find((a) => a.startsWith('--provider='));
const modelArg = args.find((a) => a.startsWith('--model='));
const engineArg = args.find((a) => a.startsWith('--engine='));
const PROVIDER = providerArg ? providerArg.slice('--provider='.length) : 'nvidia';
const MODEL = modelArg ? modelArg.slice('--model='.length) : 'z-ai/glm-5.3';
const ENGINE = engineArg ? engineArg.slice('--engine='.length) : 'llm';
const BATCH_SIZE = ENGINE === 'google' ? 12 : 6;

const GATEWAY_DIR = path.join(ROOT, 'src', 'i18n', 'catalogs', 'gateway', 'messages');

/** One tsx-run worker process does the whole translation job in-process. */
const WORKER_SOURCE = String.raw`
import fs from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const { ZavorthOnDemandTranslationService } = await import(pathToFileURL(${JSON.stringify(
  path.join(ROOT, 'src/i18n/localization/ZavorthOnDemandTranslationService.ts'),
)}).href);
const { ZavorthLlmRuntimeService } = await import(pathToFileURL(${JSON.stringify(
  path.join(ROOT, 'src/services/ZavorthLlmRuntimeService.ts'),
)}).href);
const { diffPlaceholders, extractPlaceholders } = await import(pathToFileURL(${JSON.stringify(
  path.join(ROOT, 'src/i18n/localization/placeholder-validator.ts'),
)}).href);
const { diffGlossaryTerms, formatGlossaryInvariant, getNeverTranslateTerms } = await import(pathToFileURL(${JSON.stringify(
  path.join(ROOT, 'src/i18n/localization/glossary.ts'),
)}).href);

const runtime = new ZavorthLlmRuntimeService(process.env.I18N_BULK_PROVIDER);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Dense chunk retries on reasoning models exceed the 60s OpenAI-compat fetch
// default; align the bulk worker budget with the bridge unless overridden.
const DEFAULT_BLEED_TIMEOUT_MS = 300_000;
function resolveBleedTimeoutMs() {
  const raw = process.env.ZAVORTH_I18N_LLM_TIMEOUT_MS;
  if (raw === undefined || String(raw).trim() === '') {
    return DEFAULT_BLEED_TIMEOUT_MS;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_BLEED_TIMEOUT_MS;
}
const appendLive = (msg) => {
  try {
    fs.appendFileSync(process.env.I18N_BULK_LIVE, new Date().toISOString() + ' ' + msg + '\n', 'utf8');
  } catch {}
};

let scriptBridge;
if (process.env.I18N_BULK_ENGINE === 'google') {
  // Google Translate engine (user-authorized): same bridge contract as the
  // LLM path — the service's prompt carries the ISO code and the SOURCE
  // JSON payload; we translate each string through the public gtx endpoint
  // and answer with a JSON object. Downstream validation is unchanged:
  // placeholder and glossary violators are dropped by the service before
  // anything reaches a catalog file.
  scriptBridge = {
    async completePrompt(prompt) {
      const localeMatch = /ISO code "([a-z-]+)"/.exec(prompt);
      const locale = localeMatch ? localeMatch[1] : process.env.I18N_BULK_LOCALE;
      const googleLocale = locale === 'phi' ? 'fil' : locale;
      const marker = 'SOURCE JSON:';
      const markerIndex = prompt.lastIndexOf(marker);
      if (markerIndex === -1) {
        throw new Error('google bridge: no SOURCE JSON marker in prompt');
      }
      const entries = JSON.parse(prompt.slice(markerIndex + marker.length).trim());
      const items = Object.entries(entries);
      const out = {};
      const maskSensitiveTokens = (value) => {
        const tokens = new Map();
        const protectedTokens = [
          ...new Set([
            ...extractPlaceholders(value),
            ...getNeverTranslateTerms().filter((term) => value.includes(term)),
          ]),
        ];
        let text = value;
        for (const token of protectedTokens) {
          const alias = 'ZXQPHONE' + tokens.size + 'QX';
          text = text.split(token).join(alias);
          tokens.set(alias, token);
        }
        return { text, tokens };
      };
      const restoreSensitiveTokens = (value, tokens) => {
        let restored = value;
        for (const [alias, token] of tokens) {
          restored = restored.split(alias).join(token);
        }
        return restored;
      };
      const translateText = async (text) => {
        const url =
          'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=' +
          encodeURIComponent(googleLocale) +
          '&dt=t&q=' +
          encodeURIComponent(text);
        let lastError = null;
        for (let attempt = 1; attempt <= 3; attempt += 1) {
          try {
            const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
            if (!response.ok) {
              throw new Error('HTTP ' + response.status);
            }
            const data = JSON.parse(await response.text());
            return data[0].map((segment) => segment[0]).join('');
          } catch (err) {
            lastError = err;
            if (attempt < 3) {
              appendLive('[google-retry] ' + locale + ' attempt ' + attempt + ': ' + String(err && err.message ? err.message : err).slice(0, 120));
              await sleep(attempt * 5000);
            }
          }
        }
        throw lastError;
      };
      const translateGroup = async (prepared) => {
        if (prepared.length === 0) return;
        if (prepared.length === 1) {
          const item = prepared[0];
          out[item.key] = restoreSensitiveTokens(await translateText(item.masked.text), item.masked.tokens);
          return;
        }
        const payload = Object.fromEntries(
          prepared.map((item, index) => ['x' + index, item.masked.text]),
        );
        const payloadText = JSON.stringify(payload);
        if (payloadText.length > 5500) {
          const middle = Math.ceil(prepared.length / 2);
          await translateGroup(prepared.slice(0, middle));
          await translateGroup(prepared.slice(middle));
          return;
        }
        let translatedValues;
        try {
          translatedValues = JSON.parse(await translateText(payloadText));
        } catch (err) {
          if (prepared.length === 1) throw err;
          const middle = Math.ceil(prepared.length / 2);
          await translateGroup(prepared.slice(0, middle));
          await translateGroup(prepared.slice(middle));
          return;
        }
        if (
          !translatedValues ||
          typeof translatedValues !== 'object' ||
          Array.isArray(translatedValues) ||
          Object.keys(translatedValues).length !== prepared.length
        ) {
          const middle = Math.ceil(prepared.length / 2);
          await translateGroup(prepared.slice(0, middle));
          await translateGroup(prepared.slice(middle));
          return;
        }
        for (let index = 0; index < prepared.length; index += 1) {
          const item = prepared[index];
          const translatedValue = translatedValues['x' + index];
          if (typeof translatedValue !== 'string') {
            throw new Error('google bridge returned a non-string value');
          }
          let candidate = translatedValue;
          if (candidate === item.masked.text) {
            try {
              candidate = await translateText(item.masked.text);
              await sleep(250);
            } catch (err) {
              appendLive(
                '[google-single-fallback] ' + locale + '/' + item.key + ': ' +
                  String(err && err.message ? err.message : err).slice(0, 120),
              );
            }
          }
          out[item.key] = restoreSensitiveTokens(candidate, item.masked.tokens);
        }
      };
      const preparedItems = items.map(([key, value]) => ({ key, masked: maskSensitiveTokens(value) }));
      await translateGroup(preparedItems);
      await sleep(300);
      return JSON.stringify(out, null, 2);
    },
  };
  appendLive('[engine] Google Translate bridge active');
} else {
  scriptBridge = {
  async completePrompt(prompt) {
    // Failures here are dominated by endpoint stalls (rate limiting that
    // hangs the connection for 60s instead of answering 429): the hang is
    // already the wait, so backoffs stay short and pacing between batches
    // does the real rate management.
    const BACKOFF_MS = [15000, 30000, 45000];
    let lastError = null;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      try {
          const result = await runtime.synthesize(
            'You are a precise localization engine. Follow the user instruction exactly and output only the requested payload.',
            prompt,
            {
              providerName: process.env.I18N_BULK_PROVIDER,
              modelName: process.env.I18N_BULK_MODEL,
              temperature: 0.2,
              // Dense chunk retries on reasoning models exceed the 60s adapter
              // default; align the bulk worker with the bridge budget.
              timeoutMs: resolveBleedTimeoutMs(),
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
}

const service = new ZavorthOnDemandTranslationService({
  storageDir: process.env.I18N_BULK_TM_DIR,
  providerBridge: scriptBridge,
});

/** The English source is handled by the direct bridge: the runtime never
 *  machine-translates it. This is a deliberate translation pass with the
 *  same mechanical validation. */
async function translateSourceLocale(entries) {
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
  if (task.sourceLocale) {
    translatedMap = await translateSourceLocale(entries);
  } else {
    let consecutiveFailedBatches = 0;
    for (let i = 0; i < keys.length; i += ${BATCH_SIZE}) {
      const batchEntries = {};
      for (const key of keys.slice(i, i + ${BATCH_SIZE})) batchEntries[key] = entries[key];
      const before = Object.keys(translatedMap).length;
      const pendingBefore = Object.entries(batchEntries).filter(([key]) => !translatedMap[key]).length;
      const batchStart = Date.now();
      const merged = await service.getOrTranslateStrings(locale, batchEntries);
      const batchElapsed = Date.now() - batchStart;
      for (const [key, value] of Object.entries(merged)) translatedMap[key] = value;
      const gained = Object.keys(translatedMap).length - before;
      appendLive('[bulk] ' + locale + ' ' + Math.min(i + ${BATCH_SIZE}, keys.length) + '/' + keys.length + ' (+' + gained + ' in ' + batchElapsed + 'ms, pending ' + pendingBefore + ', cached ' + Object.keys(translatedMap).length + ')');
      if (pendingBefore > 0 && gained === 0) {
        consecutiveFailedBatches += 1;
        if (consecutiveFailedBatches >= 8) {
          appendLive('[abort] ' + locale + ': 8 consecutive batches with new work and zero progress — stopping the run (resumable; re-run after the provider recovers)');
          console.log('[abort] stopping after 8 consecutive failed batches');
          process.exit(1);
        }
      } else if (gained > 0 || pendingBefore === 0) {
        consecutiveFailedBatches = 0;
      }
      // Cache-hit batches (< 1s) skip pacing. Engine batches pace lightly for
      // Google (robust endpoint) and longer for LLM endpoints with stall
      // regimes.
      if (batchElapsed >= 1000) {
        const pacingMs = process.env.I18N_BULK_ENGINE === 'google' ? 500 : 30000;
        await sleep(pacingMs);
      }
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

function isSourceLocale(locale) {
  return locale === 'en';
}

function main() {
  const recovery = JSON.parse(fs.readFileSync(RECOVERY_LIST, 'utf8'));
  const progress = loadProgress();
  const tasks = [];

  if (!surfaceArg || surfaceArg === '--surface=gateway') {
    for (const [locale, entries] of Object.entries(recovery.gateway || {})) {
      if (localeArg && locale !== localeArg.slice('--locale='.length)) continue;
      if (progress.gateway[locale]) continue;
      tasks.push({ surface: 'gateway', locale, sourceLocale: isSourceLocale(locale), entries });
    }
  }
  if (!surfaceArg || surfaceArg === '--surface=canonical') {
    for (const [locale, entries] of Object.entries(recovery.canonical || {})) {
      if (localeArg && locale !== localeArg.slice('--locale='.length)) continue;
      if (progress.canonical[locale]) continue;
      tasks.push({ surface: 'canonical', locale, sourceLocale: isSourceLocale(locale), entries });
    }
  }

  const totalStrings = tasks.reduce((sum, t) => sum + t.entries.length, 0);
  console.log(
    `pending: ${tasks.length} locale task(s), ${totalStrings} string(s) via ${ENGINE === 'google' ? 'Google Translate' : PROVIDER + '/' + MODEL}` +
      (dryRun ? ' (dry run)' : ''),
  );
  for (const task of tasks) {
    console.log(`  ${task.surface}/${task.locale}: ${task.entries.length} strings${task.sourceLocale ? ' (source path)' : ''}`);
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
        I18N_BULK_ENGINE: ENGINE,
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
      const filePath = path.join(ROOT, 'src', 'i18n', 'catalogs', task.locale + '.ts');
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
          continue;
        }
        // Overlay catalogs only hold translated leaves; the English string is
        // never present, so a blind replace can no-op here. Insert the missing
        // leaf as the section's last entry instead.
        const inserted = insertOverlayLeaf(text, dotted, value);
        if (inserted) {
          text = inserted;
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

/**
 * Overlay catalogs store only translated leaves, so the English source is
 * never present for a replace to anchor on. For a dotted key like
 * "diffReview.description", insert the translated leaf as the section's first
 * entry. Returns the updated text, or null when the section block is absent.
 */
function insertOverlayLeaf(text, dottedKey, value) {
  const segments = dottedKey.split('.');
  const leaf = segments[segments.length - 1];
  const sections = segments.slice(0, -1);
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
  let cursor = 0;
  for (const section of sections) {
    const marker = `"${section}":`;
    const at = text.indexOf(marker, cursor);
    if (at === -1) {
      return null;
    }
    cursor = at + marker.length;
  }
  const openBrace = text.indexOf('{', cursor);
  if (openBrace === -1) {
    return null;
  }
  const line = `\n    "${leaf}": "${escaped}",`;
  return text.slice(0, openBrace + 1) + line + text.slice(openBrace + 1);
}

main();
