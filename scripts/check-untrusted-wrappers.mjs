import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const canonicalPath = path.join(rootDir, 'src', 'domain', 'security', 'UntrustedContent.ts');
const srcDir = path.join(rootDir, 'src');

function collectSourceFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const canonical = fs.readFileSync(canonicalPath, 'utf8');
const tagsBlock = canonical.match(/export const UNTRUSTED_CONTENT_TAGS = \[([\s\S]*?)\] as const;/);
if (!tagsBlock) {
  console.error('[FAIL] UntrustedContent.ts: UNTRUSTED_CONTENT_TAGS not found');
  process.exit(1);
}
const registeredTags = new Set([...tagsBlock[1].matchAll(/'([^']+)'/g)].map((match) => match[1]));

const failures = [];
const unregisteredTags = new Set();
const handBuiltTags = new Map();
const nonCanonicalWrappers = new Map();
const usedOutside = new Set();

for (const file of collectSourceFiles(srcDir)) {
  if (file === canonicalPath) continue;
  const relative = path.relative(rootDir, file).replaceAll('\\', '/');
  const content = fs.readFileSync(file, 'utf8');

  for (const match of content.matchAll(/<\s*(untrusted[-_][a-z0-9_-]*)/gi)) {
    const tag = match[1];
    if (!registeredTags.has(tag)) unregisteredTags.add(tag);
    const line = content.slice(0, match.index).split('\n').length;
    handBuiltTags.set(`${relative}:${line}`, tag);
  }

  for (const match of content.matchAll(/wrapUntrusted(?:Content|Verbatim)\(\s*'([^']+)'/g)) {
    usedOutside.add(match[1]);
  }

  for (const match of content.matchAll(/(?:function|const)\s+(wrapUntrusted[A-Za-z0-9_]*)/g)) {
    const name = match[1];
    const bodyStart = content.indexOf(match[0]);
    const body = content.slice(bodyStart, bodyStart + 1200);
    const delegates = body.includes('wrapUntrustedContent(') || body.includes('wrapUntrustedVerbatim(');
    if (!delegates) {
      nonCanonicalWrappers.set(`${relative}:${name}`, name);
    }
  }
}

if (unregisteredTags.size > 0) {
  failures.push(`unregistered untrusted tags: ${[...unregisteredTags].join(', ')}`);
}
if (handBuiltTags.size > 0) {
  failures.push(`hand-built untrusted tag literals outside the canonical module: ${[...handBuiltTags.keys()].join(', ')}`);
}
if (nonCanonicalWrappers.size > 0) {
  failures.push(`wrappers not delegating to the canonical module: ${[...nonCanonicalWrappers.keys()].join(', ')}`);
}

for (const tag of usedOutside) {
  if (!registeredTags.has(tag)) failures.push(`tag used but not registered: ${tag}`);
}

const canonicalWrappers = [...canonical.matchAll(/export function (wrapUntrusted[A-Za-z0-9_]*)/g)].map((match) => match[1]);
if (canonicalWrappers.length === 0) {
  failures.push('canonical module exports no untrusted wrapper');
}

const unusedTags = [...registeredTags].filter((tag) => !usedOutside.has(tag));

if (failures.length > 0) {
  console.error('[FAIL] check-untrusted-wrappers: untrusted content wrapping is not consolidated\n');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(`[PASS] check-untrusted-wrappers: single canonical wrapper (${registeredTags.size} tags registered, ${usedOutside.size} in use).`);
if (unusedTags.length > 0) {
  console.log(`[INFO] registered tags without a call site: ${unusedTags.join(', ')}`);
}
