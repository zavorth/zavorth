#!/usr/bin/env node
/**
 * Composition and Coupling Guard (ADR-001 / ADR-003).
 *
 * Verifies bidirectional synchronization between declared methods in
 * AgentRunService.ts and installed prototype methods in specialized flows.
 *
 * Enforces:
 * 1. declare public methods in AgentRunService.ts == proto.x = in specialized flows.
 * 2. Zero getInstance() in the composition path (AgentRunService and flow installers).
 * 3. Monotonic ratchet for getInstance() in src/domain (cannot exceed complexity-baseline.json).
 * 4. Zero new eslint-disable no-explicit-any in the composition path (cannot exceed baseline).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const SERVICE_PATH = path.join(rootDir, 'src/domain/execution/infrastructure/agent/AgentRunService.ts');
const FLOW_FILES = [
  path.join(rootDir, 'src/domain/execution/infrastructure/agent/flows/AgentRunPlanningFlows.ts'),
  path.join(rootDir, 'src/domain/execution/infrastructure/agent/flows/AgentRunSelfModificationFlows.ts'),
  path.join(rootDir, 'src/domain/execution/infrastructure/agent/flows/AgentRunWatchModeFlows.ts'),
  path.join(rootDir, 'src/domain/execution/infrastructure/agent/AgentRunSwarmFlows.ts'),
];

const COMPOSITION_FILES = [
  SERVICE_PATH,
  ...FLOW_FILES,
  path.join(rootDir, 'src/domain/execution/infrastructure/agent/flows/AgentRunEvidenceFlows.ts'),
  path.join(rootDir, 'src/domain/execution/infrastructure/agent/flows/AgentRunFlows.ts'),
  path.join(rootDir, 'src/domain/execution/infrastructure/agent/flows/AgentRunSpecializedFlows.ts'),
  path.join(rootDir, 'src/domain/execution/infrastructure/agent/flows/AgentRunSpecializedFlowUtils.ts'),
];

const BASELINE_PATH = path.join(rootDir, 'config/complexity-baseline.json');

function readBaseline() {
  if (fs.existsSync(BASELINE_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
    } catch {
      return null;
    }
  }
  return null;
}

function walkDomainFiles(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(walkDomainFiles(full));
    } else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function runCheck() {
  let errors = 0;
  console.log('[check-composition] Auditing AgentRunService composition and boundaries...\n');

  // 1. Extract declared methods from AgentRunService.ts
  if (!fs.existsSync(SERVICE_PATH)) {
    console.error(`[FAIL] AgentRunService.ts not found at: ${SERVICE_PATH}`);
    process.exit(1);
  }

  const serviceContent = fs.readFileSync(SERVICE_PATH, 'utf8');
  const declaredMethods = new Set();
  const declaredLines = serviceContent.split('\n');

  for (let i = 0; i < declaredLines.length; i++) {
    const line = declaredLines[i];
    const match = line.match(/^\s*declare\s+public\s+([a-zA-Z0-9_$]+)\s*[:(]/);
    if (match) {
      declaredMethods.add(match[1]);
    }
  }

  // 2. Extract installed methods from specialized flow files
  const installedMethods = new Map(); // methodName -> filePath

  for (const flowFile of FLOW_FILES) {
    if (!fs.existsSync(flowFile)) {
      console.error(`[FAIL] Flow file not found: ${flowFile}`);
      errors++;
      continue;
    }
    const content = fs.readFileSync(flowFile, 'utf8');
    const matches = [...content.matchAll(/(?:proto|prototype)\.([a-zA-Z0-9_$]+)\s*=/g)];
    for (const m of matches) {
      const methodName = m[1];
      if (installedMethods.has(methodName)) {
        console.error(`[FAIL] Duplicate flow implementation: '${methodName}' installed in both ${installedMethods.get(methodName)} and ${flowFile}`);
        errors++;
      } else {
        installedMethods.set(methodName, flowFile);
      }
    }
  }

  // 3. Compare declared vs installed
  const missingInFlows = [...declaredMethods].filter(m => !installedMethods.has(m));
  const undeclaredInService = [...installedMethods.keys()].filter(m => !declaredMethods.has(m));

  if (missingInFlows.length > 0) {
    console.error(`[FAIL] ${missingInFlows.length} method(s) declared in AgentRunService.ts but missing prototype implementation in flows:`);
    for (const m of missingInFlows) {
      console.error(`  - declare public ${m}`);
    }
    errors++;
  }

  if (undeclaredInService.length > 0) {
    console.error(`[FAIL] ${undeclaredInService.length} method(s) installed on prototype in flows but NOT declared in AgentRunService.ts:`);
    for (const m of undeclaredInService) {
      console.error(`  - proto.${m} (in ${path.basename(installedMethods.get(m))})`);
    }
    errors++;
  }

  // 4. Check for getInstance in composition path
  for (const file of COMPOSITION_FILES) {
    if (!fs.existsSync(file)) continue;
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (/\bgetInstance\s*\(/.test(lines[i])) {
        console.error(`[FAIL] getInstance() call forbidden in composition path: ${path.relative(rootDir, file)}:${i + 1}`);
        console.error(`       ${lines[i].trim()}`);
        errors++;
      }
    }
  }

  // 5. Check for eslint-disable no-explicit-any in composition path against baseline
  const baseline = readBaseline();
  const maxCompositionAny = baseline?.compositionAnyDisables ?? 1;

  let compositionAnyCount = 0;
  for (const file of COMPOSITION_FILES) {
    if (!fs.existsSync(file)) continue;
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('eslint-disable') && lines[i].includes('no-explicit-any')) {
        compositionAnyCount++;
      }
    }
  }

  if (compositionAnyCount > maxCompositionAny) {
    console.error(`[FAIL] ESLint any-disables in composition path exceeded baseline!`);
    console.error(`       Found: ${compositionAnyCount}, Baseline maximum: ${maxCompositionAny}`);
    errors++;
  }

  // 6. Check domain getInstance ratchet against baseline if present
  if (baseline?.staticGetInstances !== undefined) {
    const domainFiles = walkDomainFiles(path.join(rootDir, 'src/domain'));
    let domainGetInstances = 0;
    for (const f of domainFiles) {
      const content = fs.readFileSync(f, 'utf8');
      const lines = content.split('\n');
      for (const line of lines) {
        if (/\bgetInstance\s*\(/.test(line)) {
          domainGetInstances++;
        }
      }
    }

    if (domainGetInstances > baseline.staticGetInstances) {
      console.error(`[FAIL] Domain static getInstance() count regressed!`);
      console.error(`       Current: ${domainGetInstances}, Baseline maximum: ${baseline.staticGetInstances}`);
      errors++;
    }
  }

  // Summary
  if (errors > 0) {
    console.error(`\n❌ [check-composition] FAILED with ${errors} violation(s).`);
    process.exit(1);
  } else {
    console.log(`[PASS] Declared methods: ${declaredMethods.size}`);
    console.log(`[PASS] Installed flow methods: ${installedMethods.size}`);
    console.log(`[PASS] Composition path clean: 0 forbidden getInstance(), ${compositionAnyCount} any-disables (within baseline limit)`);
    console.log(`\n✅ [check-composition] All checks PASSED cleanly.\n`);
    process.exit(0);
  }
}

runCheck();
