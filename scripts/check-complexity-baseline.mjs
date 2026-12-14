#!/usr/bin/env node
/**
 * Complexity Baseline Ratchet (ADR-003).
 *
 * Enforces monotonic ratchet: metrics can ONLY decrease.
 * Any regression (current > baseline) immediately fails the gate.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const BASELINE_PATH = path.join(rootDir, 'config/complexity-baseline.json');
const MANIFEST_PATH = path.join(rootDir, 'config/gate-manifest.json');
const AGENT_SERVICE_PATH = path.join(rootDir, 'src/domain/execution/infrastructure/agent/AgentRunService.ts');

function walkDir(dir, filter) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.git' && entry.name !== 'dist') {
        results = results.concat(walkDir(full, filter));
      }
    } else if (filter(full)) {
      results.push(full);
    }
  }
  return results;
}

function calculateCurrentMetrics() {
  // 1. declaredWithoutBody
  let declaredWithoutBody = 0;
  if (fs.existsSync(AGENT_SERVICE_PATH)) {
    const content = fs.readFileSync(AGENT_SERVICE_PATH, 'utf8');
    const matches = content.match(/^\s*declare\s+public\s+([a-zA-Z0-9_$]+)\s*[:(]/gm) || [];
    declaredWithoutBody = matches.length;
  }

  // 2. anyDisables in src/
  const srcFiles = walkDir(path.join(rootDir, 'src'), f => /\.(ts|tsx|js|mjs)$/.test(f));
  let anyDisables = 0;
  let compositionAnyDisables = 0;

  const compositionPrefixes = [
    'src/domain/execution/infrastructure/agent/AgentRunService.ts',
    'src/domain/execution/infrastructure/agent/flows/AgentRun',
    'src/domain/execution/infrastructure/agent/AgentRunSwarmFlows.ts'
  ];

  for (const f of srcFiles) {
    const rel = path.relative(rootDir, f).replace(/\\/g, '/');
    const isComposition = compositionPrefixes.some(p => rel.startsWith(p) || rel === p);
    const content = fs.readFileSync(f, 'utf8');
    const lines = content.split('\n');
    for (const line of lines) {
      if (line.includes('eslint-disable') && line.includes('no-explicit-any')) {
        anyDisables++;
        if (isComposition) {
          compositionAnyDisables++;
        }
      }
    }
  }

  // 3. activeGates
  let activeGates = 0;
  if (fs.existsSync(MANIFEST_PATH)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
      const productActive = (manifest.layers?.product || []).filter(e => e.status === 'active').length;
      const archActive = (manifest.layers?.architecture || []).filter(e => e.status === 'active').length;
      activeGates = productActive + archActive;
    } catch {}
  }

  // 4. contractVersions
  const contractVersionNames = new Set();
  for (const f of srcFiles) {
    const content = fs.readFileSync(f, 'utf8');
    const matches = content.match(/[A-Z0-9_]*CONTRACT_VERSION/g);
    if (matches) {
      for (const m of matches) contractVersionNames.add(m);
    }
  }
  const contractVersions = contractVersionNames.size;

  // 5. staticGetInstances
  const domainFiles = walkDir(path.join(rootDir, 'src/domain'), f => /\.(ts|tsx|js|mjs)$/.test(f));
  let staticGetInstances = 0;
  for (const f of domainFiles) {
    const content = fs.readFileSync(f, 'utf8');
    const lines = content.split('\n');
    for (const line of lines) {
      if (/\bgetInstance\s*\(/.test(line)) {
        staticGetInstances++;
      }
    }
  }

  // 6. testFiles
  const testFilesList = walkDir(path.join(rootDir, 'tests'), f => /\.(ts|tsx|js|mjs)$/.test(f));
  const testFiles = testFilesList.length;

  // 7. buildScripts
  const scriptsDir = path.join(rootDir, 'scripts');
  const buildScripts = fs.readdirSync(scriptsDir)
    .filter(f => f.startsWith('build-') && f.endsWith('.mjs')).length;

  return {
    declaredWithoutBody,
    anyDisables,
    compositionAnyDisables,
    activeGates,
    contractVersions,
    staticGetInstances,
    testFiles,
    buildScripts
  };
}

function runCheck() {
  console.log('[check-complexity-baseline] Verifying complexity metrics against baseline ratchet...\n');

  if (!fs.existsSync(BASELINE_PATH)) {
    console.error(`[FAIL] Baseline file not found at: ${BASELINE_PATH}`);
    process.exit(1);
  }

  const baselineData = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
  const baseline = baselineData.metrics || {};
  const current = calculateCurrentMetrics();

  let regressions = 0;

  console.log('| Metric | Baseline Ceiling | Current Value | Status |');
  console.log('|---|---|---|---|');

  for (const [key, maxAllowed] of Object.entries(baseline)) {
    const val = current[key];
    if (val === undefined) {
      console.log(`| ${key} | ${maxAllowed} | N/A | ⚠️ unmeasured |`);
      continue;
    }

    if (val > maxAllowed) {
      console.log(`| **${key}** | ${maxAllowed} | **${val}** | ❌ REGRESSION (+${val - maxAllowed}) |`);
      regressions++;
    } else if (val < maxAllowed) {
      console.log(`| ${key} | ${maxAllowed} | ${val} | ✅ IMPROVED (-${maxAllowed - val}) |`);
    } else {
      console.log(`| ${key} | ${maxAllowed} | ${val} | ✅ ON TARGET |`);
    }
  }

  if (typeof current.testFiles === 'number' && !('testFiles' in baseline)) {
    console.log(`| testFiles (info, ADR-063) | unbounded | ${current.testFiles} | ℹ️ TRACKED |`);
  }

  if (regressions > 0) {
    console.error(`\n❌ [check-complexity-baseline] FAILED: ${regressions} metric(s) exceeded baseline ceiling.`);
    console.error(`   ADR-003 invariant: complexity metrics can only decrease. Decreasing values ratchet down.`);
    process.exit(1);
  } else {
    console.log(`\n✅ [check-complexity-baseline] All metrics within monotonic baseline ceilings.\n`);
    process.exit(0);
  }
}

runCheck();
