#!/usr/bin/env node
/**
 * Wave B1/W0 remediation baseline ratchet.
 *
 * Counts only tracked TS/TSX files (git ls-files), keeps src/ai-gateway/** and
 * tests/** out of the headline scope, and fails when any count increases.
 * mockSuccessPatterns is a rough tripwire for mock/stub/placeholder lines, not a
 * curated count of production mock-success behavior.
 *
 * Run from the repository root. If Git metadata is external to the checkout,
 * the caller may set GIT_WORK_TREE (and GIT_DIR when needed); GIT_WORK_TREE is
 * used as the repository root.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(process.env.GIT_WORK_TREE || path.join(scriptDir, '..'));
const baselinePath = path.join(repoRoot, 'scripts', 'remediation-baseline.json');
const writeBaseline = process.argv.includes('--write-baseline');

const METRICS = {
  anyColon: {
    regex: /:\s*any\b/g,
    method: 'Occurrences of /:\\s*any\\b/.',
  },
  asAny: {
    regex: /\bas\s+any\b/g,
    method: 'Occurrences of /\\bas\\s+any\\b/.',
  },
  consoleLogWarnError: {
    regex: /console\.(log|warn|error)\b/g,
    method: 'Occurrences of /console\\.(log|warn|error)\\b/.',
  },
  emptyCatchStrict: {
    regex: /catch\s*(\([^)]*\))?\s*\{\s*\}/g,
    method: 'Occurrences of /catch\\s*(\\([^)]*\\))?\\s*\\{\\s*\\}/.',
  },
  commentOnlyCatch: {
    regex: new RegExp(
      'catch\\s*(\\([^)]*\\))?\\s*\\{\\s*(//[^\\n]*\\n\\s*|/\\*[^*]*\\*/\\s*)+\\}',
      'g',
    ),
    method:
      'Approximate occurrences of /catch\\s*(\\([^)]*\\))?\\s*\\{\\s*(//[^\\n]*\\n\\s*|/\\*[^*]*\\*\\/\\s*)+\\}/.',
  },
  phaseWaveMarkers: {
    regex: /\b(?:Phase|Wave)\s+\d+/g,
    method: 'Occurrences of /\\b(?:Phase|Wave)\\s+\\d+/.',
  },
  mockSuccessPatterns: {
    lineRegex: /\b(mock|stub|placeholder)\b/i,
    method:
      'Lines containing /\\b(mock|stub|placeholder)\\b/i; a rough tripwire, not a curated count.',
  },
};

const SCOPES = {
  headline: {
    description:
      'tracked src/** TS/TSX, excluding src/ai-gateway/** and generated .d.ts siblings of .ts files',
    metrics: [
      'anyColon',
      'asAny',
      'consoleLogWarnError',
      'emptyCatchStrict',
      'commentOnlyCatch',
      'phaseWaveMarkers',
      'mockSuccessPatterns',
    ],
    include: (file) => file.startsWith('src/') && !file.startsWith('src/ai-gateway/'),
  },
  aiGateway: {
    description:
      'tracked src/ai-gateway/** TS/TSX, excluding .next/** and generated .d.ts siblings of .ts files',
    metrics: [
      'anyColon',
      'asAny',
      'consoleLogWarnError',
      'emptyCatchStrict',
      'commentOnlyCatch',
      'phaseWaveMarkers',
      'mockSuccessPatterns',
    ],
    include: (file) =>
      file.startsWith('src/ai-gateway/') && !file.startsWith('src/ai-gateway/.next/'),
  },
  desktop: {
    description: 'tracked apps/zavorth-desktop/src/** TS/TSX',
    metrics: ['consoleLogWarnError', 'emptyCatchStrict', 'commentOnlyCatch'],
    include: (file) => file.startsWith('apps/zavorth-desktop/src/'),
  },
  tests: {
    description: 'tracked tests/** TS/TSX',
    metrics: [
      'anyColon',
      'asAny',
      'consoleLogWarnError',
      'emptyCatchStrict',
      'commentOnlyCatch',
    ],
    include: (file) => file.startsWith('tests/'),
  },
};

function git(args) {
  return execSync(`git ${args}`, {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
  });
}

function listTrackedFiles() {
  return git('ls-files -z --cached')
    .split('\0')
    .filter(Boolean)
    .map((file) => file.replace(/\\/g, '/'));
}

function isCodeFile(file, trackedFiles) {
  if (!/\.(?:ts|tsx)$/.test(file)) return false;

  // Frozen method: exclude generated declaration siblings of .ts sources.
  if (file.endsWith('.d.ts')) {
    const sourceSibling = `${file.slice(0, -'.d.ts'.length)}.ts`;
    if (trackedFiles.has(sourceSibling)) return false;
  }

  return true;
}

function countInFile(content, metricName) {
  const metric = METRICS[metricName];

  if (metric.lineRegex) {
    let count = 0;
    for (const line of content.split(/\r?\n/)) {
      if (metric.lineRegex.test(line)) count += 1;
    }
    return count;
  }

  return (content.match(metric.regex) || []).length;
}

async function readFiles(files, onContent) {
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < files.length) {
      const file = files[nextIndex++];
      const absolutePath = path.join(repoRoot, ...file.split('/'));

      try {
        onContent(await fs.promises.readFile(absolutePath, 'utf8'));
      } catch (error) {
        // A tracked file may have been deleted from the working tree.
        if (error.code !== 'ENOENT') throw error;
      }
    }
  }

  const workerCount = Math.min(32, files.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
}

async function collectMetrics() {
  const trackedFiles = listTrackedFiles();
  const trackedFileSet = new Set(trackedFiles);
  const actual = {};
  const metricDefinitions = [];

  for (const [scopeName, scope] of Object.entries(SCOPES)) {
    const files = trackedFiles.filter(
      (file) => scope.include(file) && isCodeFile(file, trackedFileSet),
    );

    const scopeCounts = Object.fromEntries(scope.metrics.map((metricName) => [metricName, 0]));
    await readFiles(files, (content) => {
      for (const metricName of scope.metrics) {
        scopeCounts[metricName] += countInFile(content, metricName);
      }
    });

    for (const metricName of scope.metrics) {
      const key = `${scopeName}.${metricName}`;
      actual[key] = scopeCounts[metricName];
      metricDefinitions.push({
        key,
        method: `${METRICS[metricName].method} Scope: ${scope.description}.`,
      });
    }
  }

  return { actual, metricDefinitions };
}

function readBaseline() {
  if (!fs.existsSync(baselinePath)) {
    console.error(`[FAIL] Baseline not found: ${path.relative(repoRoot, baselinePath)}`);
    console.error('Run: node scripts/check-remediation-baseline.mjs --write-baseline');
    return null;
  }

  try {
    return JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  } catch (error) {
    console.error(`[FAIL] Could not parse baseline: ${error.message}`);
    return null;
  }
}

function baselineValue(entry) {
  return typeof entry === 'number' ? entry : entry?.baseline;
}

function printTable(actual, baselineMetrics) {
  console.log('| Metric | Actual | Baseline | Status |');
  console.log('|---|---:|---:|---|');

  for (const key of Object.keys(actual)) {
    const baseline = baselineValue(baselineMetrics[key]);
    const status = actual[key] > baseline ? 'FAIL' : actual[key] < baseline ? 'IMPROVED' : 'PASS';
    console.log(`| ${key} | ${actual[key]} | ${baseline} | ${status} |`);
  }
}

function writeBaselineFile(actual, metricDefinitions) {
  const head = git('rev-parse HEAD').trim();
  const metrics = {};

  for (const definition of metricDefinitions) {
    metrics[definition.key] = {
      baseline: actual[definition.key],
      method: definition.method,
    };
  }

  const baseline = {
    schemaVersion: 1,
    generatedAt: {
      gitHead: head,
      note: head,
    },
    countingMethod: {
      trackedFiles: 'git ls-files -z --cached',
      codeExtensions: ['.ts', '.tsx'],
      excludedFromCodeMetrics: [
        'src/ai-gateway/.next/**',
        'generated .d.ts siblings of tracked .ts files',
      ],
      headline: SCOPES.headline.description,
      aiGateway: SCOPES.aiGateway.description,
      desktop: SCOPES.desktop.description,
      tests: SCOPES.tests.description,
    },
    metrics,
  };

  fs.writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`, 'utf8');
  console.log(`Baseline written to ${path.relative(repoRoot, baselinePath)} (git HEAD ${head}).`);
}

async function run() {
  const { actual, metricDefinitions } = await collectMetrics();

  if (writeBaseline) {
    writeBaselineFile(actual, metricDefinitions);
    printTable(actual, Object.fromEntries(metricDefinitions.map(({ key }) => [key, actual[key]])));
    return;
  }

  const baseline = readBaseline();
  if (!baseline) {
    process.exitCode = 1;
    return;
  }

  const baselineMetrics = baseline.metrics || {};
  const missing = Object.keys(actual).filter((key) => baselineValue(baselineMetrics[key]) === undefined);
  if (missing.length > 0) {
    console.error(`[FAIL] Baseline is missing metric(s): ${missing.join(', ')}`);
    process.exitCode = 1;
    return;
  }

  printTable(actual, baselineMetrics);

  const regressions = Object.keys(actual).filter(
    (key) => actual[key] > baselineValue(baselineMetrics[key]),
  );

  if (regressions.length > 0) {
    console.error(`\n[FAIL] ${regressions.length} metric(s) increased above baseline:`);
    for (const key of regressions) {
      const baselineValue_ = baselineValue(baselineMetrics[key]);
      console.error(`- ${key}: ${actual[key]} > ${baselineValue_} (+${actual[key] - baselineValue_})`);
    }
    process.exitCode = 1;
    return;
  }

  console.log('\n[PASS] All remediation metrics are at or below baseline.');
}

run().catch((error) => {
  console.error(`[FAIL] ${error.stack || error.message}`);
  process.exitCode = 1;
});
