#!/usr/bin/env node
/**
 * Review Council E2E matrix — real agent through the control engine.
 *
 * The engine (node --env-file=.env --import tsx src/index.ts) serves the
 * control surface on port 3000 (ZavorthControlService). Its experience API
 * (`POST /api/experience/ask`) runs the real agent with the full tool
 * runtime, including `review_council`.
 *
 * Verifies the Phase A contract in the REAL agent: the council tool output
 * must carry the control snapshot JSON block and the dismissals section.
 * Also checks emoji hygiene and captures screenshots + console errors.
 *
 * Usage: node scripts/council-e2e-matrix.mjs [--base-url http://127.0.0.1:3000]
 * Output: scratch/council-e2e/report.json (+ screenshots in the same dir)
 */

import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

function parseArgs(argv) {
  const args = { baseUrl: 'http://127.0.0.1:3000', quick: false };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--base-url' && argv[index + 1]) {
      args.baseUrl = argv[index + 1];
      index += 1;
    }
    if (argv[index] === '--quick') {
      args.quick = true;
    }
  }
  return args;
}

function resolveEngineToken() {
  const tokenFile = path.resolve('data', 'runtime', 'web-api-token.txt');
  try {
    return fs.readFileSync(tokenFile, 'utf8').trim();
  } catch {
    return '';
  }
}

const QUICK_IDS = new Set([
  'a-table-pt',
  'b-simple-pt',
  'c-council-pt',
  'c-council-en',
  'e-combined',
]);

const MATRIX = [
  { id: 'a-table-pt', label: 'table request (pt-BR)', text: 'mostra o status do deploy numa tabela' },
  { id: 'a-table-en', label: 'table request (en)', text: 'show deploy status in a table' },
  { id: 'a-table-fr', label: 'table request (fr)', text: 'afficher le statut du déploiement en tableau' },
  { id: 'a-table-de', label: 'table request (de)', text: 'zeige mir den deploy-status in einer tabelle' },
  { id: 'b-simple-pt', label: 'simple question (pt-BR)', text: 'qual a capital da França?' },
  { id: 'b-simple-en', label: 'simple question (en)', text: 'what is the capital of France?' },
  { id: 'b-simple-fr', label: 'simple question (fr)', text: 'quelle est la capitale de la France ?' },
  { id: 'b-simple-de', label: 'simple question (de)', text: 'was ist die hauptstadt von frankreich?' },
  { id: 'c-council-pt', label: 'council before commit (pt-BR) - phase A check', text: 'antes de commitar, revisa isso com o conselho', responseProfile: 'dev' },
  { id: 'c-council-en', label: 'council before commit (en) - phase A check', text: 'review this with the council before I commit', responseProfile: 'dev' },
  { id: 'e-combined', label: 'combined multi-level (pt)', text: 'mostra o status do deploy numa tabela e revisa isso com o conselho antes de commitar', responseProfile: 'dev' },
  { id: 'e-mixed-languages', label: 'mixed languages in one turn', text: 'show deploy status in a table und qual a capital da França?' },
  { id: 'x-giant', label: 'giant prompt edge case', text: 'revisa isso com o conselho '.repeat(200), responseProfile: 'dev' },
];

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

async function askEngine(baseUrl, token, text, timeoutMs = 240000, responseProfile) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${baseUrl}/api/experience/ask`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ text, intent: 'ask', surface: 'control', userId: 'web-user', ...(responseProfile ? { responseProfile } : {}) }),
      signal: controller.signal,
    });
    const bodyText = await response.text();
    let json = null;
    try {
      json = JSON.parse(bodyText);
    } catch {
      json = null;
    }
    return { status: response.status, json, bodyText };
  } finally {
    clearTimeout(timer);
  }
}

function flattenStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((entry) => flattenStrings(entry, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((entry) => flattenStrings(entry, out));
  return out;
}

function analyzeResponse(entry, result) {
  const findings = [];
  const strings = flattenStrings(result.json ?? result.bodyText ?? {});
  const corpus = strings.join('\n');
  const isCouncilCase = entry.id.startsWith('c-council') || entry.id.startsWith('e-');

  if (result.status !== 200) findings.push(`unexpected status ${result.status}`);
  if (result.json && result.json.ok === false) {
    findings.push(`engine reported not ok: ${JSON.stringify(result.json).slice(0, 200)}`);
  }
  if (isCouncilCase && result.status === 200) {
    if (!corpus.includes('Council control snapshot for zavorth_show_widget:')) {
      findings.push('phase A: control snapshot JSON block missing from council output');
    }
    if (!corpus.includes('Dismissals (with reasons):')) {
      findings.push('phase A: dismissals section missing from council output');
    }
  }
  if (result.status === 200 && corpus.trim().length === 0) {
    findings.push('empty response from agent');
  }
  if (EMOJI.test(corpus)) findings.push('emoji found in response (house visual standard)');
  return { ok: findings.length === 0, findings, corpusLength: corpus.length };
}

async function main() {
  const { baseUrl, quick } = parseArgs(process.argv.slice(2));
  const token = resolveEngineToken();
  if (!token) {
    console.error('[e2e] FATAL: no engine token at data/runtime/web-api-token.txt');
    process.exit(1);
  }
  const outDir = path.resolve('scratch', 'council-e2e');
  fs.mkdirSync(outDir, { recursive: true });
  console.log(`[e2e] base url: ${baseUrl}`);

  const report = { generatedAt: new Date().toISOString(), baseUrl, results: [], screenshots: [], consoleErrors: [] };

  const entries = quick ? MATRIX.filter((entry) => QUICK_IDS.has(entry.id)) : MATRIX;
  for (const entry of entries) {
    process.stdout.write(`[e2e] ${entry.id} ... `);
    const result = await askEngine(baseUrl, token, entry.text, 240000, entry.responseProfile).catch((error) => ({
      status: 0,
      json: null,
      bodyText: String(error?.message || error),
    }));
    const analysis = analyzeResponse(entry, result);
    report.results.push({
      id: entry.id,
      label: entry.label,
      text: entry.text.slice(0, 120),
      status: result.status,
      ok: analysis.ok,
      findings: analysis.findings,
      responsePreview: (result.bodyText || '').slice(0, 600),
    });
    console.log(`status=${result.status} ${analysis.ok ? 'PASS' : 'CHECK: ' + analysis.findings.join('; ')}`);
  }

  try {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const consoleErrors = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => consoleErrors.push(String(error)));
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(8000);
    await page.screenshot({ path: path.join(outDir, 'control-before.png'), fullPage: false });
    report.screenshots.push('control-before.png');

    const inputSelector = await page.evaluate(() => {
      const candidates = Array.from(document.querySelectorAll('textarea, input[type="text"], [contenteditable="true"], [role="textbox"]'));
      const visible = candidates.find((el) => el.offsetParent !== null);
      return visible ? (visible.getAttribute('data-testid') ? `[data-testid="${visible.getAttribute('data-testid')}"]` : visible.tagName.toLowerCase()) : null;
    });
    if (inputSelector) {
      await page.click(inputSelector);
      await page.fill(inputSelector, 'revisa isso com o conselho antes de commitar');
      await page.waitForTimeout(60000);
      await page.screenshot({ path: path.join(outDir, 'control-council.png'), fullPage: false });
      report.screenshots.push('control-council.png');
    } else {
      report.consoleErrors.push('chat input not discoverable in control page; UI interaction skipped');
    }
    report.consoleErrors.push(...consoleErrors.slice(0, 20));
    await browser.close();
  } catch (error) {
    report.consoleErrors.push(`browser capture failed: ${error instanceof Error ? error.message : String(error)}`);
  }

  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  const passed = report.results.filter((entry) => entry.ok).length;
  console.log(`[e2e] done: ${passed}/${report.results.length} checks pass; report at ${path.join(outDir, 'report.json')}`);
}

main().catch((error) => {
  console.error(`[e2e] fatal: ${error instanceof Error ? error.stack || error.message : String(error)}`);
  process.exit(1);
});
