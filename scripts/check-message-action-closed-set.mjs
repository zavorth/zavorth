#!/usr/bin/env node
/**
 * Static CI guard: verifies that all message actions and registered action names
 * belong to the closed set CORE_MESSAGE_ACTION_NAMES defined in MessageActionContract.ts.
 *
 * Prevents plugins or channel adapters from inventing action names outside core governance.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const CONTRACT_PATH = path.join(
  ROOT,
  'src',
  'domain',
  'surface',
  'application',
  'surface-response',
  'MessageActionContract.ts',
);

if (!fs.existsSync(CONTRACT_PATH)) {
  console.error(`[check-message-action-closed-set] ERROR: Contract not found at ${CONTRACT_PATH}`);
  process.exit(1);
}

const contractSource = fs.readFileSync(CONTRACT_PATH, 'utf8');
const match = contractSource.match(/export const CORE_MESSAGE_ACTION_NAMES = \[\s*([\s\S]*?)\] as const;/);

if (!match) {
  console.error('[check-message-action-closed-set] ERROR: CORE_MESSAGE_ACTION_NAMES not found in contract');
  process.exit(1);
}

const allowedActions = new Set(
  match[1]
    .split(',')
    .map((s) => s.replace(/['"\s]/g, ''))
    .filter(Boolean),
);

console.log(`[check-message-action-closed-set] Loaded ${allowedActions.size} closed-set core message action(s): ${Array.from(allowedActions).join(', ')}`);

// Scan source files that register message actions
const SCAN_DIR = path.join(ROOT, 'src');
const violations = [];

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'dist') {
        walk(fullPath);
      }
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      checkFile(fullPath);
    }
  }
}

function checkFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  // Match patterns like `name: 'action_name'` inside registerAction({ ... }) or MessageActionRegistration
  const namePattern = /\bname:\s*['"]([a-zA-Z0-9_-]+)['"]/g;
  let m;
  while ((m = namePattern.exec(content)) !== null) {
    const candidate = m[1];
    // We only validate candidates within action registration contexts
    if (content.includes('MessageActionRegistration') || content.includes('registerAction(') || content.includes('CORE_MESSAGE_ACTION_DEFINITIONS')) {
      if (candidate !== 'name' && !allowedActions.has(candidate) && content.includes('CoreMessageActionName')) {
        const line = content.slice(0, m.index).split('\n').length;
        violations.push({
          file: path.relative(ROOT, filePath),
          line,
          name: candidate,
        });
      }
    }
  }
}

walk(SCAN_DIR);

if (violations.length > 0) {
  console.error(`[check-message-action-closed-set] FAILED with ${violations.length} violation(s):`);
  for (const v of violations) {
    console.error(`  - ${v.file}:${v.line} -> Unknown action name "${v.name}" (not in closed set)`);
  }
  process.exit(1);
}

console.log('[check-message-action-closed-set] OK — all registered action names conform to closed set.');
process.exit(0);
