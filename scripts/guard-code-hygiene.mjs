#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const TARGET_DIRS = process.argv.slice(2);
const roots = TARGET_DIRS.length > 0 ? TARGET_DIRS : ['src/domain/security', 'src/domain/execution/orchestrator'];

const EMPTY_CATCH_REGEX = /catch\s*(?:\([^)]*\))?\s*\{\s*\}/g;
const DOUBLE_UNKNOWN_CAST_REGEX = /\bas\s+unknown\s+as\b/g;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const stat = fs.statSync(dir);
  if (stat.isFile()) {
    if (/\.(ts|tsx)$/.test(dir) && !dir.endsWith('.d.ts')) out.push(dir);
    return out;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      walk(full, out);
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

const findings = [];
for (const root of roots) {
  for (const file of walk(root)) {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (EMPTY_CATCH_REGEX.test(line)) {
        findings.push({ kind: 'empty-catch', file, line: i + 1, text: line.trim() });
      }
      EMPTY_CATCH_REGEX.lastIndex = 0;
      if (DOUBLE_UNKNOWN_CAST_REGEX.test(line)) {
        findings.push({ kind: 'unknown-cast', file, line: i + 1, text: line.trim() });
      }
      DOUBLE_UNKNOWN_CAST_REGEX.lastIndex = 0;
    }
  }
}

console.log(`[guard-code-hygiene] Scanned ${roots.join(', ')} -> findings: ${findings.length}`);
for (const f of findings.slice(0, 20)) {
  console.log(`  [${f.kind}] ${f.file}:${f.line} -> ${f.text}`);
}
if (findings.length > 0) {
  process.exit(1);
}
