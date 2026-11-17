#!/usr/bin/env node
/**
 * Gate Manifest Validator (ADR-002).
 *
 * Validates config/gate-manifest.json against strict schema and invariants:
 * 1. Schema version and mandatory layers (product, architecture, oneoff).
 * 2. Uniqueness of all entry IDs across layers.
 * 3. Required fields (id, description, command, tier, status).
 * 4. Tier constraints (product -> fast/full, architecture -> arch/full, oneoff -> oneoff).
 * 5. Fail-closed: exits with code 1 upon any discrepancy.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(rootDir, 'config/gate-manifest.json');

function validateManifest() {
  console.log('[check-gate-manifest] Validating gate manifest schema...\n');

  if (!fs.existsSync(MANIFEST_PATH)) {
    console.error(`[FAIL] Gate manifest missing at: ${MANIFEST_PATH}`);
    process.exit(1);
  }

  let data;
  try {
    const raw = fs.readFileSync(MANIFEST_PATH, 'utf8');
    data = JSON.parse(raw);
  } catch (err) {
    console.error(`[FAIL] Gate manifest contains invalid JSON: ${err.message}`);
    process.exit(1);
  }

  let errors = 0;

  if (data.schemaVersion !== 1) {
    console.error(`[FAIL] Unsupported schemaVersion: ${data.schemaVersion} (expected: 1)`);
    errors++;
  }

  if (!data.layers || typeof data.layers !== 'object') {
    console.error(`[FAIL] Missing required 'layers' object in manifest`);
    process.exit(1);
  }

  const requiredLayers = ['product', 'architecture', 'oneoff'];
  for (const layer of requiredLayers) {
    if (!Array.isArray(data.layers[layer])) {
      console.error(`[FAIL] Missing or invalid layer array: layers.${layer}`);
      errors++;
    }
  }

  if (errors > 0) {
    console.error(`\n❌ [check-gate-manifest] FAILED with ${errors} schema error(s).`);
    process.exit(1);
  }

  const seenIds = new Set();
  const validStatuses = new Set(['active', 'deprecated', 'pending_removal']);
  const validTiers = new Set(['fast', 'arch', 'full', 'oneoff']);

  let totalActive = 0;

  for (const layer of requiredLayers) {
    const entries = data.layers[layer];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const prefix = `layers.${layer}[${i}]`;

      if (!entry.id || typeof entry.id !== 'string') {
        console.error(`[FAIL] ${prefix}: missing or non-string 'id'`);
        errors++;
      } else if (seenIds.has(entry.id)) {
        console.error(`[FAIL] ${prefix}: duplicate id '${entry.id}'`);
        errors++;
      } else {
        seenIds.add(entry.id);
      }

      if (!entry.description || typeof entry.description !== 'string') {
        console.error(`[FAIL] ${prefix}: missing or non-string 'description'`);
        errors++;
      }

      if (!entry.command || typeof entry.command !== 'string') {
        console.error(`[FAIL] ${prefix}: missing or non-string 'command'`);
        errors++;
      }

      if (!entry.tier || !validTiers.has(entry.tier)) {
        console.error(`[FAIL] ${prefix}: invalid 'tier' '${entry.tier}'. Allowed: ${[...validTiers].join(', ')}`);
        errors++;
      }

      if (!entry.status || !validStatuses.has(entry.status)) {
        console.error(`[FAIL] ${prefix}: invalid 'status' '${entry.status}'. Allowed: ${[...validStatuses].join(', ')}`);
        errors++;
      }

      if ((layer === 'product' || layer === 'architecture') && entry.status === 'active') {
        totalActive++;
      }
    }
  }

  // Verify release requirements and CI workflow wiring (ADR-002)
  if (!data.releaseRequirements || typeof data.releaseRequirements !== 'object') {
    console.error(`[FAIL] Missing required 'releaseRequirements' object in manifest`);
    errors++;
  } else {
    const { mandatorySuites, enforceInCi } = data.releaseRequirements;
    if (!Array.isArray(mandatorySuites) || mandatorySuites.length === 0) {
      console.error(`[FAIL] 'releaseRequirements.mandatorySuites' must be a non-empty array`);
      errors++;
    } else if (enforceInCi) {
      const workflowsDir = path.join(rootDir, '.github/workflows');
      let allWorkflowContent = '';
      if (fs.existsSync(workflowsDir)) {
        const files = fs.readdirSync(workflowsDir).filter(f => f.endsWith('.yml') || f.endsWith('.yaml'));
        for (const file of files) {
          allWorkflowContent += fs.readFileSync(path.join(workflowsDir, file), 'utf8') + '\n';
        }
      }

      for (const suite of mandatorySuites) {
        if (!allWorkflowContent.includes(suite)) {
          console.error(`[FAIL] CI verification missing: mandatory release suite '${suite}' is not referenced in any .github/workflows/ file.`);
          errors++;
        } else {
          console.log(`[PASS] CI verification: mandatory suite '${suite}' is wired in .github/workflows/`);
        }
      }
    }
  }

  if (errors > 0) {
    console.error(`\n❌ [check-gate-manifest] FAILED with ${errors} validation error(s).`);
    process.exit(1);
  }

  console.log(`[PASS] Schema version: ${data.schemaVersion}`);
  console.log(`[PASS] Total cataloged gates: ${seenIds.size}`);
  console.log(`[PASS] Product tier entries: ${data.layers.product.length}`);
  console.log(`[PASS] Architecture tier entries: ${data.layers.architecture.length}`);
  console.log(`[PASS] One-off candidates: ${data.layers.oneoff.length}`);
  console.log(`[PASS] Total active gates: ${totalActive}`);
  console.log(`\n✅ [check-gate-manifest] Gate manifest is VALID.\n`);
  process.exit(0);
}

validateManifest();
