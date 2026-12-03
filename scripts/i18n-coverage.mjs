#!/usr/bin/env node
/**
 * Translation-coverage report and gate (checklist §8 row 9).
 *
 * Coverage data is cumulative and machine-local (~/.zavorth/coverage/), so this
 * command runs a hermetic self-test FIRST that proves the collector, the
 * snapshot math, and the threshold enforcement (including the blocking of a
 * violating catalog-backed locale). It then reports the local machine's real
 * counters and enforces the configured minimum catalog+TM percentages from
 * config/i18n-coverage.json — only for locales that accumulated enough
 * events, so fresh machines with no data are never blocked.
 *
 * Output modes:
 *   node scripts/i18n-coverage.mjs             human-readable report + gate
 *   node scripts/i18n-coverage.mjs --json      machine-readable summary
 *   node scripts/i18n-coverage.mjs --html      also writes i18n-coverage-report.html
 *   node scripts/i18n-coverage.mjs --reset     explicit maintenance: zero all counters
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const COVERAGE_MODULE_PATH = path.join(ROOT, 'src', 'i18n', 'localization', 'coverage-metrics.ts');
const CONFIG_PATH = path.join(ROOT, 'config', 'i18n-coverage.json');
const LOADER_DIR = path.join(ROOT, '.tmp', 'i18n-coverage');
const LOCAL_COVERAGE_PATH = path.join(os.homedir(), '.zavorth', 'coverage', 'i18n-coverage.json');
const HTML_REPORT_PATH = path.join(ROOT, 'i18n-coverage-report.html');

const wantJson = process.argv.includes('--json');
const wantHtml = process.argv.includes('--html');
const wantReset = process.argv.includes('--reset');

function readConfig() {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  } catch (err) {
    return { ok: false, error: `config unreadable: ${err instanceof Error ? err.message : String(err)}` };
  }
  const enforcement = parsed?.enforcement;
  if (enforcement === null || typeof enforcement !== 'object') {
    return { ok: false, error: 'enforcement must be an object' };
  }
  if (typeof enforcement.minEventsPerLocale !== 'number' || enforcement.minEventsPerLocale < 0) {
    return { ok: false, error: 'enforcement.minEventsPerLocale must be a non-negative number' };
  }
  const thresholds = enforcement.thresholds;
  if (thresholds === null || typeof thresholds !== 'object') {
    return { ok: false, error: 'enforcement.thresholds must be an object' };
  }
  for (const group of ['catalogBackedLocales', 'undeclaredLocales']) {
    const value = thresholds[group]?.minCatalogPlusTmPercent;
    if (typeof value !== 'number' || value < 0 || value > 100) {
      return { ok: false, error: `thresholds.${group}.minCatalogPlusTmPercent must be a percentage (0-100)` };
    }
  }
  return {
    ok: true,
    thresholds: {
      minEventsPerLocale: enforcement.minEventsPerLocale,
      catalogBackedLocales: { minCatalogPlusTmPercent: thresholds.catalogBackedLocales.minCatalogPlusTmPercent },
      undeclaredLocales: { minCatalogPlusTmPercent: thresholds.undeclaredLocales.minCatalogPlusTmPercent },
    },
  };
}

function ensureChecker() {
  fs.mkdirSync(LOADER_DIR, { recursive: true });
  const checkerPath = path.join(LOADER_DIR, 'coverage-checker.mjs');
  const checker = [
    "import { mkdtempSync, rmSync } from 'node:fs';",
    "import { tmpdir } from 'node:os';",
    "import { join } from 'node:path';",
    "import { pathToFileURL } from 'node:url';",
    "const { TranslationCoverageCollector } = await import(",
    "  pathToFileURL(process.env.I18N_COVERAGE_MODULE_PATH).href,",
    ");",
    "const THRESHOLDS = JSON.parse(process.env.I18N_COVERAGE_THRESHOLDS);",
    "const mode = process.env.I18N_COVERAGE_MODE;",
    "if (mode === 'report' || mode === 'reset') {",
    "  const collector = new TranslationCoverageCollector({ storagePath: process.env.I18N_COVERAGE_LOCAL_PATH });",
    "  if (mode === 'reset') {",
    "    collector.reset();",
    "    console.log(JSON.stringify({ mode: 'reset', snapshot: collector.getSnapshot() }));",
    "  } else {",
    "    console.log(JSON.stringify({",
    "      mode: 'report',",
    "      snapshot: collector.getSnapshot(),",
    "      evaluations: collector.evaluate(THRESHOLDS),",
    "    }));",
    "  }",
    "} else {",
    "  const failures = [];",
    "  const expect = (condition, message) => { if (!condition) failures.push(message); };",
    "  const dir = mkdtempSync(join(tmpdir(), 'zavorth-coverage-selftest-'));",
    "  try {",
    "    const storagePath = join(dir, 'coverage.json');",
    "    const healthy = new TranslationCoverageCollector({ storagePath });",
    "    for (let i = 0; i < 90; i += 1) healthy.record('en', 'catalog-served');",
    "    for (let i = 0; i < 10; i += 1) healthy.record('en', 'ai-validated');",
    "    for (let i = 0; i < 10; i += 1) healthy.record('en', 'ai-validated', 'dynamic');",
    "    let snap = healthy.getSnapshot().en;",
    "    expect(snap.catalogEvents === 100, 'en catalog events: expected 100, got ' + snap.catalogEvents);",
    "    expect(snap.catalogPercent === 90, 'en catalog percent: expected 90, got ' + snap.catalogPercent);",
    "    expect(snap.catalogPlusTmPercent === 90, 'en catalog+tm percent: expected 90, got ' + snap.catalogPlusTmPercent);",
    "    expect(snap.dynamicEvents === 10 && snap.dynamicByKind['ai-validated'] === 10, 'dynamic bucket must stay separate');",
    "    expect(snap.catalogBackedLocale === true, 'en must classify as a catalog-backed locale');",
    "    let evaluation = healthy.evaluate(THRESHOLDS).find((item) => item.locale === 'en');",
    "    expect(evaluation?.applies === true && evaluation?.ok === true, 'healthy en must pass the 80% threshold');",
    "    const violating = new TranslationCoverageCollector({ storagePath: join(dir, 'bad.json') });",
    "    for (let i = 0; i < 30; i += 1) violating.record('en', 'catalog-served');",
    "    for (let i = 0; i < 70; i += 1) violating.record('en', 'ai-validated');",
    "    evaluation = violating.evaluate(THRESHOLDS).find((item) => item.locale === 'en');",
    "    expect(evaluation?.applies === true && evaluation?.ok === false, 'violating en (30%) must be blocked by the 80% threshold');",
    "    expect(evaluation?.catalogPlusTmPercent === 30, 'violating en must report 30% catalog+tm');",
    "    const sparse = new TranslationCoverageCollector({ storagePath: join(dir, 'sparse.json') });",
    "    for (let i = 0; i < 10; i += 1) sparse.record('en', 'catalog-served');",
    "    evaluation = sparse.evaluate(THRESHOLDS).find((item) => item.locale === 'en');",
    "    expect(evaluation?.applies === false, 'sparse locale below min events must not be enforced');",
    "    const undeclared = new TranslationCoverageCollector({ storagePath: join(dir, 'undeclared.json') });",
    "    for (let i = 0; i < 50; i += 1) undeclared.record('xx', 'ai-validated');",
    "    evaluation = undeclared.evaluate(THRESHOLDS).find((item) => item.locale === 'xx');",
    "    expect(evaluation?.applies === true && evaluation?.ok === true, 'undeclared locale (threshold 0) must pass');",
    "    const empty = new TranslationCoverageCollector({ storagePath: join(dir, 'empty.json') });",
    "    expect(Object.keys(empty.getSnapshot()).length === 0 && empty.evaluate(THRESHOLDS).length === 0, 'no data must yield no evaluations');",
    "    const reloaded = new TranslationCoverageCollector({ storagePath });",
    "    expect(reloaded.getSnapshot().en?.catalogEvents === 100, 'counters must survive restarts');",
    "    reloaded.reset();",
    "    expect(Object.keys(reloaded.getSnapshot()).length === 0, 'reset must zero the counters');",
    "  } finally {",
    "    rmSync(dir, { recursive: true, force: true });",
    "  }",
    "  console.log(JSON.stringify({ mode: 'selftest', failures }));",
    "}",
    '',
  ].join('\n');
  fs.writeFileSync(checkerPath, checker);
  return checkerPath;
}

function runChecker(checkerPath, mode) {
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), checkerPath],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        I18N_COVERAGE_MODULE_PATH: COVERAGE_MODULE_PATH,
        I18N_COVERAGE_THRESHOLDS: JSON.stringify(currentThresholds),
        I18N_COVERAGE_MODE: mode,
        I18N_COVERAGE_LOCAL_PATH: LOCAL_COVERAGE_PATH,
      },
    },
  );
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || `exit ${result.status}`).slice(0, 600);
    return { ok: false, error: detail };
  }
  try {
    return { ok: true, report: JSON.parse(result.stdout) };
  } catch (err) {
    return { ok: false, error: `checker report parse failed: ${err instanceof Error ? err.message : String(err)}` };
  }
}

function renderHtml(summary) {
  const rows = Object.entries(summary.snapshot)
    .map(([locale, snap]) => {
      return `      <tr><td>${escapeHtml(locale)}</td><td>${snap.catalogBackedLocale ? 'catalog-backed' : snap.declared ? 'registry' : 'undeclared'}</td><td>${snap.catalogEvents}</td><td>${snap.catalogPercent}%</td><td>${snap.tmPercent}%</td><td>${snap.aiPercent}%</td><td>${snap.fallbackPercent}%</td><td><strong>${snap.catalogPlusTmPercent}%</strong></td><td>${snap.dynamicEvents}</td></tr>`;
    })
    .join('\n');
  const evaluations = summary.evaluations
    .map(
      (item) =>
        `      <tr class="${item.ok ? 'ok' : 'violation'}"><td>${escapeHtml(item.locale)}</td><td>${item.thresholdPercent}%</td><td>${item.eventsConsidered}</td><td>${item.catalogPlusTmPercent}%</td><td>${item.ok ? 'OK' : 'VIOLATION'}</td><td>${escapeHtml(item.reason)}</td></tr>`,
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Zavorth i18n coverage</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 2rem; color: #1a1a1a; }
  table { border-collapse: collapse; margin-bottom: 2rem; }
  th, td { border: 1px solid #d0d0d0; padding: 0.4rem 0.8rem; text-align: left; }
  th { background: #f4f4f4; }
  tr.violation td { background: #fde8e8; }
  tr.ok td:last-child { color: #0a7a2f; }
  h2 { margin-top: 2rem; }
</style>
</head>
<body>
<h1>Zavorth i18n coverage</h1>
<p>Generated ${new Date().toISOString()} · thresholds: catalog-backed ≥ ${summary.thresholds.catalogBackedLocales.minCatalogPlusTmPercent}% catalog+TM, undeclared ≥ ${summary.thresholds.undeclaredLocales.minCatalogPlusTmPercent}%, enforcement after ${summary.thresholds.minEventsPerLocale} events per locale.</p>
<h2>Per-locale coverage (catalog bucket)</h2>
<table>
  <thead><tr><th>Locale</th><th>Class</th><th>Events</th><th>Catalog</th><th>TM</th><th>AI</th><th>English fallback</th><th>Catalog+TM</th><th>Dynamic events</th></tr></thead>
  <tbody>
${rows || '      <tr><td colspan="9">No translation events recorded yet.</td></tr>'}
  </tbody>
</table>
<h2>Threshold evaluations</h2>
<table>
  <thead><tr><th>Locale</th><th>Threshold</th><th>Events</th><th>Catalog+TM</th><th>Status</th><th>Reason</th></tr></thead>
  <tbody>
${evaluations || '      <tr><td colspan="6">No evaluations (no data).</td></tr>'}
  </tbody>
</table>
</body>
</html>
`;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&' + 'amp;')
    .replaceAll('<', '&' + 'lt;')
    .replaceAll('>', '&' + 'gt;')
    .replaceAll('"', '&' + 'quot;');
}

const configResult = readConfig();
const currentThresholds = configResult.ok ? configResult.thresholds : null;

function main() {
  const failures = [];
  if (!configResult.ok) failures.push(`config: ${configResult.error}`);

  const checkerPath = ensureChecker();
  const selftest = runChecker(checkerPath, 'selftest');
  if (!selftest.ok) {
    failures.push(`selftest could not run: ${selftest.error}`);
  } else {
    failures.push(...(selftest.report.failures ?? []));
  }

  let reset = null;
  if (wantReset) {
    reset = runChecker(checkerPath, 'reset');
    if (!reset.ok) failures.push(`reset could not run: ${reset.error}`);
  }

  const report = runChecker(checkerPath, 'report');
  if (!report.ok) {
    failures.push(`report could not run: ${report.error}`);
  }

  const snapshot = report.ok ? report.report.snapshot : {};
  const evaluations = report.ok ? report.report.evaluations : [];
  const violations = evaluations.filter((item) => !item.ok);
  const ok = failures.length === 0 && violations.length === 0;

  const summary = {
    ok,
    thresholds: currentThresholds,
    coveragePath: LOCAL_COVERAGE_PATH,
    localeCount: Object.keys(snapshot).length,
    snapshot,
    evaluations,
    violationCount: violations.length,
    reset: reset?.ok ? true : null,
    failureCount: failures.length,
    failures: failures.slice(0, 50),
  };

  if (wantHtml) {
    fs.writeFileSync(HTML_REPORT_PATH, renderHtml(summary), 'utf8');
  }

  if (wantJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log('i18n:coverage — translation coverage by source');
    console.log(
      `  thresholds: catalog-backed >= ${currentThresholds?.catalogBackedLocales.minCatalogPlusTmPercent}% catalog+TM, undeclared >= ${currentThresholds?.undeclaredLocales.minCatalogPlusTmPercent}%, enforced after ${currentThresholds?.minEventsPerLocale} events per locale`,
    );
    if (reset?.ok) console.log('  counters reset (explicit maintenance)');
    const locales = Object.keys(snapshot);
    if (locales.length === 0) {
      console.log('  coverage data: empty (no translation events recorded yet)');
    } else {
      console.log('  per-locale coverage (catalog bucket):');
      for (const [locale, snap] of Object.entries(snapshot)) {
        console.log(
          `    - ${locale} [${snap.catalogBackedLocale ? 'catalog-backed' : snap.declared ? 'registry' : 'undeclared'}]: ${snap.catalogEvents} events | catalog ${snap.catalogPercent}% | tm ${snap.tmPercent}% | ai ${snap.aiPercent}% | en-fallback ${snap.fallbackPercent}% | catalog+tm ${snap.catalogPlusTmPercent}% | dynamic ${snap.dynamicEvents}`,
        );
      }
    }
    if (evaluations.length > 0) {
      console.log('  threshold evaluations:');
      for (const item of evaluations) {
        console.log(
          `    - ${item.locale}: ${item.ok ? 'OK' : 'VIOLATION'} (${item.catalogPlusTmPercent}% catalog+tm vs ${item.thresholdPercent}% required, ${item.reason})`,
        );
      }
    }
    if (wantHtml) console.log(`  html report: ${path.relative(ROOT, HTML_REPORT_PATH)}`);
    if (failures.length) {
      console.log('\nFailures:');
      for (const failure of failures) console.log(`  - ${failure}`);
    }
    console.log(ok ? '\nResult: OK' : '\nResult: FAIL');
  }

  process.exit(ok ? 0 : 1);
}

if (!configResult.ok) {
  console.error(`i18n:coverage: ${configResult.error}`);
  process.exit(1);
}

main();
