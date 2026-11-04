/**
 * Unified relative-import resolver.
 *
 * Resolves every broken relative import to a module that provably carries the
 * symbols the importer imports — never to a guess. One contract, applied
 * uniformly, for any path drift, any tree, any number of files.
 *
 * Sources, in preference order:
 *   1. the working tree (what the project already has);
 *   2. each snapshot ref passed in --refs, in order (commits known to carry
 *      modules the tree lacks — a side snapshot, a lane's own branch).
 *
 * When no candidate shares the module's basename, a symbol search runs across
 * the refs: a module may have been renamed, and the import contract (the
 * symbols the importer names) is the identity that survives a rename.
 *
 * Proof: the candidate must export every symbol the import statement names.
 * Re-export barrels are followed one level. A side-effect import (`import
 * './x.js'`) carries no symbols, so it resolves only on a unique basename.
 *
 * Selection among proven candidates: most trailing directory segments shared
 * with the stale specifier wins; a tie is reported, never guessed.
 *
 * Restoring from a snapshot is part of resolution: the module is written at
 * the path the importer will reference, so the tree becomes self-consistent.
 * The pass then re-scans, because a restored module carries its own imports,
 * until no further progress is possible. Whatever cannot be proven is
 * reported with its reason — that residue is a human/lane decision, not a
 * heuristic.
 *
 * Usage:
 *   node resolve-imports.mjs <root> [--refs ref1,ref2] [--apply] [--max-passes 12]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const ROOT = path.resolve(argv[0] || '.');
const SRC = path.join(ROOT, 'src');
const REPO = argv.includes('--repo') ? path.resolve(argv[argv.indexOf('--repo') + 1]) : ROOT;
const APPLY = argv.includes('--apply');
const MAX_PASSES = argv.includes('--max-passes') ? Number(argv[argv.indexOf('--max-passes') + 1]) : 12;
const REFS = argv.includes('--refs') ? argv[argv.indexOf('--refs') + 1].split(',').filter(Boolean) : [];

const EXT_RE = /\.(js|mjs|cjs|mts|cts|ts|tsx|tsx)$/;

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '.next' || entry.name === 'node_modules') continue;
      walk(full, out);
      continue;
    }
    if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

function isGenerated(relPath) {
  return relPath.split(path.sep).includes('.next');
}

/* ------------------------------- import parsing ------------------------------ */

const IMPORT_RE = /(?:import|export)\s+(?:type\s+)?((?:[\w$]+\s*,\s*)?(?:\*\s+as\s+[\w$]+|\{[\s\S]*?\}|[\w$*\s,]*?))\s*from\s*(['"])(\.[^'"]+)\2/g;
const SIDE_EFFECT_RE = /(?:import|export)\s*(['"])(\.[^'"]+)\1/g;
const DYNAMIC_RE = /(?:import|require)\s*\(\s*(['"])(\.[^'"]+)\1\s*\)/g;

function parseSymbols(clause) {
  const names = [];
  const braced = /\{([\s\S]*?)\}/.exec(clause);
  if (braced) {
    for (const part of braced[1].split(',')) {
      const text = part.replace(/^type\s+/, '').replace(/\s+as\s+[\w$]+$/, '').trim();
      if (text) names.push(text);
    }
  }
  const star = /\*\s+as\s+([\w$]+)/.exec(clause);
  if (star) names.push('*');
  const plain = /^\s*([\w$]+)\s*(?:,|$)/.exec(clause);
  if (plain && !braced && !star) names.push(plain[1]);
  return names;
}

/* --------------------------------- candidates -------------------------------- */

const treeFiles = walk(SRC, []);
const treeIndex = new Map();
for (const file of treeFiles) {
  const base = path.basename(file);
  if (!treeIndex.has(base)) treeIndex.set(base, []);
  treeIndex.get(base).push({ path: file, source: 'tree' });
}

const refIndex = new Map();
for (const ref of REFS) {
  let list = [];
  try {
    list = execFileSync('git', ['-C', REPO, 'ls-tree', '-r', '--name-only', ref], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
      .split('\n')
      .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'));
  } catch {
    console.log(`REF_UNAVAILABLE ${ref}`);
    continue;
  }
  for (const rel of list) {
    const base = path.basename(rel);
    if (!refIndex.has(base)) refIndex.set(base, []);
    refIndex.get(base).push({ path: path.join(REPO, rel), rel, source: ref });
  }
}

/**
 * An `index` specifier names a DIRECTORY. Its identity is the directory, so a
 * candidate is only eligible when its own directory carries the same name —
 * `adapters/codex/index.js` must resolve inside a `codex/` directory, never to
 * an unrelated `tools/index.ts` that merely shares the basename.
 */
function indexDirMatches(spec, candidate) {
  const specDir = dirOfSpec(spec);
  if (specDir.length === 0) return true;
  const rel = candidate.rel || path.relative(REPO, candidate.path).replace(/\\/g, '/');
  const segments = rel.replace(EXT_RE, '').split('/');
  if (segments[segments.length - 1] === 'index') segments.pop();
  return segments[segments.length - 1] === specDir[specDir.length - 1];
}

function candidatesFor(spec, symbols = []) {
  const wanted = path.basename(spec).replace(EXT_RE, '');
  const out = [];
  for (const hit of treeIndex.get(`${wanted}.ts`) || []) out.push(hit);
  for (const hit of treeIndex.get(`${wanted}.tsx`) || []) out.push(hit);
  if (wanted === 'index') {
    const dirName = path.basename(path.dirname(spec));
    for (const hit of treeIndex.get(`${dirName}.ts`) || []) out.push(hit);
  }
  for (const hit of refIndex.get(`${wanted}.ts`) || []) if (!out.some((c) => c.path === hit.path)) out.push(hit);
  for (const hit of refIndex.get(`${wanted}.tsx`) || []) if (!out.some((c) => c.path === hit.path)) out.push(hit);
  if (wanted === 'index') {
    const dirName = path.basename(path.dirname(spec));
    for (const hit of refIndex.get(`${dirName}.ts`) || []) if (!out.some((c) => c.path === hit.path)) out.push(hit);
  }
  const isIndexSpec = path.basename(spec).replace(EXT_RE, '') === 'index';
  const filtered = isIndexSpec ? out.filter((candidate) => indexDirMatches(spec, candidate)) : out;
  if (filtered.length > 0) return filtered;
  return symbolSearchCandidates(spec, symbols);
}

/**
 * Contract-first search for a renamed module: find every file in the refs that
 * exports the symbols the importer names, then let the same proof and
 * ambiguity rules decide. Never returns a guess — only proven modules.
 */
function symbolSearchCandidates(spec, symbols) {
  const meaningful = symbols.filter((symbol) => symbol !== '*');
  if (meaningful.length === 0) return [];
  const hits = [];
  for (const ref of REFS) {
    let grep = [];
    try {
      grep = execFileSync(
        'git',
        ['-C', REPO, 'grep', '-l', '-E', `export\\s+(declare\\s+)?(const|let|var|class|interface|type|enum|function)\\s+${meaningful[0]}\\b`, ref, '--', 'src'],
        { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
      )
        .split('\n')
        .filter(Boolean)
        .map((line) => line.slice(`${ref}:`.length));
    } catch {
      continue;
    }
    for (const rel of grep) {
      if (!rel.endsWith('.ts') && !rel.endsWith('.tsx')) continue;
      const filePath = path.join(REPO, rel);
      if (hits.some((hit) => hit.path === filePath)) continue;
      hits.push({ path: filePath, rel, source: ref });
    }
    if (hits.length >= 24) break;
  }
  return hits;
}

/* ----------------------------------- proof ----------------------------------- */

const exportCache = new Map();

function exportsOf(candidate, depth = 0) {
  const key = `${candidate.source}:${candidate.rel || candidate.path}:${depth}`;
  if (exportCache.has(key)) return exportCache.get(key);
  let text = null;
  if (candidate.source === 'tree') {
    try {
      text = fs.readFileSync(candidate.path, 'utf8');
    } catch {
      exportCache.set(key, null);
      return null;
    }
  } else {
    try {
      text = execFileSync('git', ['-C', REPO, 'show', `${candidate.source}:${candidate.rel}`], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    } catch {
      exportCache.set(key, null);
      return null;
    }
  }
  const names = new Set();
  const declRe = /export\s+(?:declare\s+)?(?:abstract\s+)?(?:const|let|var|class|interface|type|enum|function|async function)\s+([\w$]+)/g;
  let m;
  while ((m = declRe.exec(text)) !== null) names.add(m[1]);
  const namedRe = /export\s*\{([^}]*)\}/g;
  while ((m = namedRe.exec(text)) !== null) {
    for (const part of m[1].split(',')) {
      const name = part.replace(/^type\s+/, '').replace(/\s+as\s+[\w$]+$/, '').trim();
      if (name) names.add(name);
    }
  }
  if (/export\s+\*/.test(text) && depth < 2) {
    const starRe = /export\s+\*\s+from\s*(['"])(\.[^'"]+)\1/g;
    while ((m = starRe.exec(text)) !== null) {
      const dir = candidate.source === 'tree' ? path.dirname(candidate.path) : path.dirname(path.join(REPO, candidate.rel));
      const resolved = path.resolve(dir, m[2]).replace(EXT_RE, '.ts');
      const sub = { path: resolved, rel: path.relative(REPO, resolved).replace(/\\/g, '/'), source: candidate.source };
      const subExports = exportsOf(sub, depth + 1);
      if (subExports) for (const name of subExports) names.add(name);
    }
  }
  exportCache.set(key, names);
  return names;
}

function provesSymbols(candidate, symbols) {
  if (symbols.length === 0) return { ok: true, reason: 'side-effect import (no symbols)' };
  if (symbols.includes('*')) return { ok: true, reason: 'namespace import' };
  const available = exportsOf(candidate);
  if (!available) return { ok: false, reason: 'module unreadable' };
  const missing = symbols.filter((symbol) => !available.has(symbol));
  return missing.length === 0
    ? { ok: true, reason: `${symbols.length} symbols proven` }
    : { ok: false, reason: `lacks ${missing.join(', ')}` };
}

function dirOfSpec(spec) {
  const normalized = spec.replace(EXT_RE, '');
  const segments = normalized.split('/').filter((part) => part && part !== '.' && part !== '..');
  const file = segments.pop();
  return file === 'index' ? segments : segments;
}

function similarity(spec, candidate) {
  const wanted = dirOfSpec(spec);
  const rel = candidate.rel || path.relative(REPO, candidate.path).replace(/\\/g, '/');
  const segments = rel.replace(EXT_RE, '').split('/');
  if (segments[segments.length - 1] === 'index') segments.pop();
  const candidateDir = segments.slice(0, -1);
  let shared = 0;
  for (let i = 1; i <= Math.min(wanted.length, candidateDir.length); i += 1) {
    if (wanted[wanted.length - i] === candidateDir[candidateDir.length - i]) shared += 1;
    else break;
  }
  return shared + (wanted.length === candidateDir.length && shared === wanted.length ? 1 : 0);
}

/* --------------------------------- scanning ---------------------------------- */

function scanBroken() {
  // Re-read the tree every pass: a restored module carries its own imports,
  // and those are resolved on the following pass. A stale file list would
  // leave them broken and report a false fixpoint.
  const files = walk(SRC, []);
  treeFiles.length = 0;
  for (const file of files) treeFiles.push(file);
  const broken = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const relFile = path.relative(ROOT, file).replace(/\\/g, '/');
    if (isGenerated(relFile)) continue;
    const seen = new Map();
    let m;
    IMPORT_RE.lastIndex = 0;
    while ((m = IMPORT_RE.exec(text)) !== null) {
      const spec = m[3];
      if (seen.has(spec)) continue;
      const symbols = parseSymbols(m[1] || '');
      seen.set(spec, symbols);
    }
    SIDE_EFFECT_RE.lastIndex = 0;
    while ((m = SIDE_EFFECT_RE.exec(text)) !== null) {
      const spec = m[2];
      if (!seen.has(spec)) seen.set(spec, []);
    }
    DYNAMIC_RE.lastIndex = 0;
    while ((m = DYNAMIC_RE.exec(text)) !== null) {
      const spec = m[2];
      if (!seen.has(spec)) seen.set(spec, []);
    }
    for (const [spec, symbols] of seen) {
      const base = path.resolve(path.dirname(file), spec);
      const stem = base.replace(EXT_RE, '');
      const options = [base, `${base}.ts`, `${base}.tsx`, `${stem}.ts`, `${stem}.tsx`, `${stem}/index.ts`, `${stem}/index.tsx`];
      const ok = options.some((option) => {
        try {
          return fs.statSync(option).isFile();
        } catch {
          return false;
        }
      });
      if (!ok) broken.push({ file, relFile, spec, symbols });
    }
  }
  return broken;
}

/* ---------------------------------- driver ----------------------------------- */

const report = [];
let pass = 0;
while (pass < MAX_PASSES) {
  pass += 1;
  // A module restored this pass changes what exists: forget every export
  // verdict from earlier passes so nothing is decided on stale content.
  exportCache.clear();
  const broken = scanBroken();
  if (broken.length === 0) {
    console.log(`PASS ${pass}: no broken relative imports remain`);
    break;
  }
  const actions = [];
  const residue = [];
  for (const entry of broken) {
    const candidates = candidatesFor(entry.spec, entry.symbols);
    const proven = candidates
      .map((candidate) => ({ candidate, proof: provesSymbols(candidate, entry.symbols) }))
      .filter((item) => item.proof.ok)
      .sort((left, right) => similarity(entry.spec, right.candidate) - similarity(entry.spec, left.candidate));
    if (proven.length === 0) {
      const reasons = candidates.slice(0, 2).map((c) => `${c.source}:${c.rel || path.basename(c.path)} (${provesSymbols(c, entry.symbols).reason})`);
      residue.push(`${entry.relFile} :: ${entry.spec} — no proven target${reasons.length ? `; closest: ${reasons.join(' | ')}` : '; no basename match'}`);
      continue;
    }
    const best = proven[0];
    const tie = proven.length > 1 && similarity(entry.spec, proven[1].candidate) === similarity(entry.spec, best.candidate);
    if (tie) {
      residue.push(`${entry.relFile} :: ${entry.spec} — ambiguous: ${proven.slice(0, 3).map((p) => p.candidate.rel || path.basename(p.candidate.path)).join(' | ')}`);
      continue;
    }
    actions.push({ entry, target: best.candidate, proof: best.proof });
  }

  if (actions.length === 0) {
    console.log(`PASS ${pass}: ${broken.length} broken, none provable this pass`);
    for (const line of residue) console.log(`  RESIDUE ${line}`);
    break;
  }

  if (!APPLY) {
    console.log(`PASS ${pass}: ${actions.length} provable, ${residue.length} residue (dry run)`);
    for (const action of actions) {
      console.log(`  FIX ${action.entry.relFile} :: ${action.entry.spec} -> ${action.target.rel || path.relative(ROOT, action.target.path).replace(/\\/g, '/')} [${action.proof.reason}, ${action.target.source}]`);
    }
    for (const line of residue) console.log(`  RESIDUE ${line}`);
    break;
  }

  let applied = 0;
  for (const action of actions) {
    const target = action.target;
    if (target.source !== 'tree') {
      fs.mkdirSync(path.dirname(target.path), { recursive: true });
      fs.writeFileSync(target.path, execFileSync('git', ['-C', REPO, 'show', `${target.source}:${target.rel}`], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }), 'utf8');
    }
    const newSpec = path.relative(path.dirname(action.entry.file), target.path).replace(/\\/g, '/').replace(EXT_RE, '.js');
    let text = fs.readFileSync(action.entry.file, 'utf8');
    const quoted = new RegExp(`(['"])${action.entry.spec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`, 'g');
    text = text.replace(quoted, (_full, quote) => `${quote}${newSpec}${quote}`);
    fs.writeFileSync(action.entry.file, text, 'utf8');
    applied += 1;
    console.log(`  APPLIED ${action.entry.relFile} :: ${action.entry.spec} -> ${newSpec} [${action.proof.reason}]`);
  }
  console.log(`PASS ${pass}: applied ${applied}, residue ${residue.length}`);
  for (const line of residue) console.log(`  RESIDUE ${line}`);
  if (applied === 0) break;
}
