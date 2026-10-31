#!/usr/bin/env node
/**
 * Review Council E2E matrix — real agent through the control engine.
 *
 * The engine (`node --env-file=.env --import tsx src/index.ts`) serves the
 * control surface on port 3000 (ZavorthControlService). Its experience API
 * (`POST /api/experience/ask`) runs the real agent with the full tool
 * runtime, including `review_council`.
 *
 * Execution model: resumable. Every prompt result is appended to
 * `scratch/council-e2e/report.json` immediately, and the full response body
 * is dumped to `scratch/council-e2e/full-<id>.json`. Prompts that already
 * hold a 200 response are skipped on the next run, so an environment
 * restart costs only a re-boot — never progress.
 *
 * Long agent turns (the council runs five reviewers) take minutes; per-prompt
 * timeouts are declared per entry so a council prompt is never cut short.
 * Emoji in a chat answer is reported as a warning, not a failure: the house
 * visual standard governs rendered surfaces, not operator conversation.
 *
 * Usage: node scripts/council-e2e-matrix.mjs [--base-url http://127.0.0.1:3000]
 * Output: scratch/council-e2e/report.json (+ full responses in the same dir)
 */

import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve('scratch', 'council-e2e');
const REPORT_PATH = path.join(OUT_DIR, 'report.json');

const MATRIX = [
  { id: 'a-table-pt', label: 'table request (pt-BR)', text: 'mostra o status do deploy numa tabela', timeoutMs: 300000 },
  { id: 'a-table-en', label: 'table request (en)', text: 'show deploy status in a table', timeoutMs: 300000 },
  { id: 'a-table-fr', label: 'table request (fr)', text: 'afficher le statut du déploiement en tableau', timeoutMs: 300000 },
  { id: 'a-table-de', label: 'table request (de)', text: 'zeige mir den deploy-status in einer tabelle', timeoutMs: 300000 },
  { id: 'b-simple-pt', label: 'simple question (pt-BR)', text: 'qual a capital da França?', timeoutMs: 300000 },
  { id: 'b-simple-en', label: 'simple question (en)', text: 'what is the capital of France?', timeoutMs: 300000 },
  { id: 'b-simple-fr', label: 'simple question (fr)', text: 'quelle est la capitale de la France ?', timeoutMs: 300000 },
  { id: 'b-simple-de', label: 'simple question (de)', text: 'was ist die hauptstadt von frankreich?', timeoutMs: 300000 },
  { id: 'c-council-pt', label: 'council before commit (pt-BR) - phase A check', text: 'antes de commitar, revisa isso com o conselho', timeoutMs: 1200000, council: true },
  { id: 'c-council-en', label: 'council before commit (en) - phase A check', text: 'review this with the council before I commit', timeoutMs: 1200000, council: true },
  { id: 'e-combined', label: 'combined multi-level (pt)', text: 'mostra o status do deploy numa tabela e revisa isso com o conselho antes de commitar', timeoutMs: 1200000, council: true },
  { id: 'e-mixed-languages', label: 'mixed languages in one turn', text: 'show deploy status in a table und qual a capital da França?', timeoutMs: 300000 },
  { id: 'x-giant', label: 'giant prompt edge case', text: 'revisa isso com o conselho '.repeat(200), timeoutMs: 1200000, council: true },
];

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function parseArgs(argv) {
  const args = { baseUrl: 'http://127.0.0.1:3000', resume: true };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--base-url') args.baseUrl = argv[index + 1] || args.baseUrl;
    if (argv[index] === '--no-resume') args.resume = false;
  }
  return args;
}

function resolveEngineToken() {
  try {
    return fs.readFileSync(path.resolve('data', 'runtime', 'web-api-token.txt'), 'utf8').trim();
  } catch {
    return '';
  }
}

function loadReport() {
  try {
    return JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8'));
  } catch {
    return { generatedAt: new Date().toISOString(), baseUrl: '', results: [] };
  }
}

function saveReport(report) {
  report.generatedAt = new Date().toISOString();
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
}

function flattenStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((entry) => flattenStrings(entry, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((entry) => flattenStrings(entry, out));
  return out;
}

async function askEngine(baseUrl, token, entry) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), entry.timeoutMs ?? 300000);
  try {
    const response = await fetch(`${baseUrl}/api/experience/ask`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        connection: 'close',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        text: entry.text,
        intent: 'ask',
        surface: 'control',
        userId: 'web-user',
        ...(entry.council ? { responseProfile: 'dev' } : {}),
      }),
      signal: controller.signal,
    });
    const bodyText = await response.text();
    fs.writeFileSync(path.join(OUT_DIR, `full-${entry.id}.json`), bodyText);
    return { status: response.status, bodyText };
  } catch (error) {
    const errorCause = error && typeof error === 'object' && 'cause' in error ? error.cause : undefined;
    const bodyText = JSON.stringify(
      {
        transportFailure: true,
        error: String(error?.message || error),
        cause: errorCause instanceof Error ? errorCause.message : String(errorCause ?? ''),
      },
      null,
      2,
    );
    fs.writeFileSync(path.join(OUT_DIR, `full-${entry.id}.json`), bodyText);
    return { status: 0, bodyText };
  } finally {
    clearTimeout(timer);
  }
}

function parseResponseBody(bodyText) {
  try {
    return JSON.parse(bodyText);
  } catch {
    return null;
  }
}

function analyze(entry, result) {
  const findings = [];
  const warnings = [];
  const corpus = result.bodyText;
  const json = parseResponseBody(result.bodyText);

  if (result.status !== 200) findings.push(`unexpected status ${result.status}`);
  if (json && json.ok === false) {
    findings.push(`engine reported not ok: ${JSON.stringify(json.error ?? json.message ?? 'unknown')}`);
  }
  if (entry.council && result.status === 200) {
    if (!corpus.includes('Council control snapshot for zavorth_show_widget:')) {
      findings.push('phase A: control snapshot JSON block missing from council output');
    }
    if (!corpus.includes('Dismissals (with reasons):')) {
      findings.push('phase A: dismissals section missing from council output');
    }
  }
  if (result.status === 200 && corpus.trim().length === 0) findings.push('empty response from agent');
  if (result.status === 200 && EMOJI.test(corpus)) {
    warnings.push('emoji present in operator conversation (informational - rendered surfaces only)');
  }

  return { ok: findings.length === 0, findings, warnings };
}

async function main() {
  const { baseUrl, resume } = parseArgs(process.argv.slice(2));
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const token = resolveEngineToken();
  const report = loadReport();
  report.baseUrl = baseUrl;
  console.log(`[e2e] base url: ${baseUrl} (resume: ${resume ? 'on' : 'off'})`);

  let already = 0;
  for (const entry of MATRIX) {
    const previous = resume ? report.results.find((row) => row.id === entry.id) : undefined;
    if (previous && previous.status === 200 && previous.ok) {
      already += 1;
      continue;
    }

    process.stdout.write(`[e2e] ${entry.id} (timeout ${Math.round((entry.timeoutMs ?? 300000) / 60000)}m) ... `);
    const result = await askEngine(baseUrl, token, entry);
    const analysis = analyze(entry, result);
    const row = {
      id: entry.id,
      label: entry.label,
      text: entry.text.slice(0, 120),
      status: result.status,
      ok: analysis.ok,
      findings: analysis.findings,
      warnings: analysis.warnings,
      responsePreview: result.bodyText.slice(0, 600),
    };
    report.results = [...report.results.filter((row) => row.id !== entry.id), row];
    saveReport(report);
    console.log(`status=${result.status} ${analysis.ok ? 'PASS' : 'CHECK: ' + analysis.findings.join('; ')}${analysis.warnings.length ? ' | ' + analysis.warnings.join('; ') : ''}`);
  }

  const answered = report.results.filter((row) => row.status === 200).length;
  console.log(`[e2e] answered: ${answered}/${MATRIX.length} (skipped already answered: ${already}); report at ${REPORT_PATH}`);
}

main().catch((error) => {
  console.error(`[e2e] fatal: ${error instanceof Error ? error.stack || error.message : String(error)}`);
  process.exit(1);
});
