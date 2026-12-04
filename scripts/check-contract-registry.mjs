#!/usr/bin/env node
/**
 * Contract Registry Gate (Phase 3 / ADR-006).
 *
 * Validates single-source-of-truth contract versions in src/contracts/registry.ts:
 * - Strict `as const` literal shape in registry (no type annotation, spread, satisfies, Object.freeze)
 * - Strict `export const X_CONTRACT_VERSION = CONTRACTS.X;` in modules (preserves literal typeof)
 * - Zero orphan keys and zero undefined keys
 * - Monotonic inline-declaration ceiling in config/contract-registry-baseline.json
 * - Byte-identical value parity against git HEAD
 */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const REGISTRY_REL = 'src/contracts/registry.ts';
const REGISTRY_PATH = path.join(rootDir, REGISTRY_REL);
const BASELINE_PATH = path.join(rootDir, 'config/contract-registry-baseline.json');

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

function parseRegistry(content, sourceLabel) {
  const errors = [];
  if (/\bsatisfies\b/.test(content)) errors.push(`${sourceLabel}: 'satisfies' is forbidden in registry`);
  if (/Object\.freeze\b/.test(content)) errors.push(`${sourceLabel}: 'Object.freeze' is forbidden in registry`);
  if (/export\s+const\s+CONTRACTS\s*:/.test(content)) errors.push(`${sourceLabel}: type annotation on CONTRACTS is forbidden`);

  const matches = [...content.matchAll(/export\s+const\s+CONTRACTS\s*=\s*\{([\s\S]*?)\}\s*as\s+const\s*;/g)];
  if (matches.length !== 1) {
    errors.push(`${sourceLabel}: expected exactly 1 'export const CONTRACTS = { ... } as const;', found ${matches.length}`);
    return { entries: new Map(), errors };
  }

  const body = matches[0][1];
  const entries = new Map();
  let prevKey = null;

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('...')) {
      errors.push(`${sourceLabel}: spread syntax is forbidden: ${line}`);
      continue;
    }
    if (line.startsWith('[')) {
      errors.push(`${sourceLabel}: computed key is forbidden: ${line}`);
      continue;
    }
    const m = line.match(/^([A-Z0-9_]+)\s*:\s*(?:(['"])(.*)\2|(\d+))\s*,?$/);
    if (!m) {
      errors.push(`${sourceLabel}: invalid registry entry (must be SCREAMING_SNAKE: literal): ${line}`);
      continue;
    }
    const key = m[1];
    const value = m[4] !== undefined ? Number(m[4]) : m[3];
    if (entries.has(key)) {
      errors.push(`${sourceLabel}: duplicate registry key '${key}'`);
      continue;
    }
    if (prevKey !== null && prevKey > key) {
      errors.push(`${sourceLabel}: keys not in alphabetical order ('${prevKey}' before '${key}')`);
    }
    prevKey = key;
    entries.set(key, value);
  }

  return { entries, errors };
}

function gitShowOrNull(relPath) {
  try {
    return execSync(`git show HEAD:${relPath}`, { cwd: rootDir, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  } catch {
    return null;
  }
}

function main() {
  console.log('[check-contract-registry] Validating contract version registry...');

  if (!fs.existsSync(BASELINE_PATH)) {
    console.error(`[FAIL] Missing baseline file: ${BASELINE_PATH}`);
    process.exit(1);
  }
  const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
  const maxInline = baseline.metrics?.inlineLiteralDeclarations ?? 0;
  const allowDupValues = baseline.allowlistedDuplicateValues || {};

  if (!fs.existsSync(REGISTRY_PATH)) {
    console.error(`[FAIL] Missing registry file: ${REGISTRY_REL}`);
    process.exit(1);
  }

  const regContent = fs.readFileSync(REGISTRY_PATH, 'utf8');
  const { entries: registry, errors } = parseRegistry(regContent, REGISTRY_REL);

  // Check duplicate values inside registry
  const regValCounts = new Map();
  for (const [k, v] of registry.entries()) {
    const sk = String(v);
    if (!regValCounts.has(sk)) regValCounts.set(sk, []);
    regValCounts.get(sk).push(k);
  }
  for (const [val, keys] of regValCounts.entries()) {
    const allowed = allowDupValues[val] ?? 1;
    if (keys.length > allowed) {
      errors.push(`${REGISTRY_REL}: duplicate value '${val}' across keys [${keys.join(', ')}]`);
    }
  }

  // Scan src/ for *_CONTRACT_VERSION declarations
  const srcFiles = walkDir(path.join(rootDir, 'src'), (f) => /\.(ts|tsx|js|mjs)$/.test(f));
  const usedKeys = new Map(); // key -> Array<{ file, name }>
  let inlineCount = 0;

  for (const f of srcFiles) {
    const rel = path.relative(rootDir, f).replace(/\\/g, '/');
    if (rel === REGISTRY_REL) continue;
    const content = fs.readFileSync(f, 'utf8');

    const declRegex = /export\s+const\s+([A-Z0-9_]+_CONTRACT_VERSION)\b([\s\S]*?);/g;
    let m;
    while ((m = declRegex.exec(content)) !== null) {
      const name = m[1];
      const rest = m[2].trim();
      const fullStmt = m[0];

      // Check if it's a migrated CONTRACTS.<KEY> declaration
      const strictMatch = fullStmt.match(/^export\s+const\s+([A-Z0-9_]+_CONTRACT_VERSION)\s*=\s*CONTRACTS\.([A-Z0-9_]+)\s*;$/);
      if (strictMatch) {
        const key = strictMatch[2];
        if (!registry.has(key)) {
          errors.push(`${rel}: '${name}' references unknown key 'CONTRACTS.${key}'`);
        } else {
          if (!usedKeys.has(key)) usedKeys.set(key, []);
          usedKeys.get(key).push({ file: rel, name });
        }
        continue;
      }

      // If it mentions CONTRACTS anywhere or uses forbidden casts/annotations while referencing CONTRACTS, fail immediately
      if (/\bCONTRACTS\b/.test(rest) || /\bcontractVersion\s*\(/.test(rest)) {
        errors.push(`${rel}: '${name}' violates strict registry binding syntax (found: ${fullStmt.replace(/\s+/g, ' ')})`);
        continue;
      }

      // Otherwise it is an unmigrated inline literal / alias
      inlineCount++;
      if (maxInline === 0) {
        errors.push(`${rel}: inline/non-registry contract declaration '${name}' forbidden (baseline inlineLiteralDeclarations=0)`);
      }
    }
  }

  if (inlineCount > maxInline) {
    errors.push(`inlineLiteralDeclarations=${inlineCount} exceeds baseline ceiling ${maxInline}`);
  }

  // Check for orphan keys in registry
  for (const key of registry.keys()) {
    if (!usedKeys.has(key)) {
      errors.push(`${REGISTRY_REL}: orphan key 'CONTRACTS.${key}' is not used by any module in src/`);
    }
  }

  // Verify byte-identical values against HEAD
  const headRegistryContent = gitShowOrNull(REGISTRY_REL);
  const headRegistry = headRegistryContent ? parseRegistry(headRegistryContent, `HEAD:${REGISTRY_REL}`).entries : new Map();

  for (const [key, val] of registry.entries()) {
    if (headRegistry.has(key)) {
      if (headRegistry.get(key) !== val) {
        errors.push(`${REGISTRY_REL}: value for '${key}' changed from HEAD (${JSON.stringify(headRegistry.get(key))} -> ${JSON.stringify(val)})`);
      }
    } else {
      // Newly added to registry in this diff: verify against HEAD literal in declaring file(s)
      const refs = usedKeys.get(key) || [];
      for (const ref of refs) {
        const headFile = gitShowOrNull(ref.file);
        if (!headFile) continue;
        const hm = headFile.match(new RegExp(`export\\s+const\\s+${ref.name}\\b(?:\\s*:\\s*[^=]+)?\\s*=\\s*([^;]+);`));
        if (!hm) continue;
        const rhs = hm[1].trim();
        const sm = rhs.match(/^(['"])(.*)\1(?:\s+as\s+const)?$/s);
        if (sm && sm[2] !== val) {
          errors.push(`${REGISTRY_REL}: value for '${key}' (${JSON.stringify(val)}) diverges from HEAD:${ref.file} (${JSON.stringify(sm[2])})`);
        } else if (/^\d+(?:\s+as\s+const)?$/.test(rhs) && parseInt(rhs, 10) !== val) {
          errors.push(`${REGISTRY_REL}: numeric value for '${key}' (${val}) diverges from HEAD:${ref.file}`);
        }
      }
    }
  }

  if (errors.length > 0) {
    console.error(`\n❌ [check-contract-registry] Found ${errors.length} violation(s):`);
    for (const err of errors.slice(0, 25)) console.error(`  - ${err}`);
    if (errors.length > 25) console.error(`  ... and ${errors.length - 25} more.`);
    process.exit(1);
  }

  console.log(`[PASS] Registry entries: ${registry.size} | Migrated usages: ${[...usedKeys.values()].reduce((a, b) => a + b.length, 0)} | Remaining inline: ${inlineCount}/${maxInline}`);
  console.log('✅ [check-contract-registry] All contract version invariants PASSED.');
}

main();
