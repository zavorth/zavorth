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
const DEBUG = argv.includes('--debug') ? argv[argv.indexOf('--debug') + 1] : null;
const MAX_PASSES = argv.includes('--max-passes') ? Number(argv[argv.indexOf('--max-passes') + 1]) : 12;
const REFS = argv.includes('--refs') ? argv[argv.indexOf('--refs') + 1].split(',').filter(Boolean) : [];
// An arbitrary source tree on disk (another worktree, a colleague's checkout):
// a directory of modules that already resolve, used with the same proof
// contract as a ref. Lets a broken tree be repaired against a live tree that
// no commit carries yet.
const SOURCE = argv.includes('--source') ? path.resolve(argv[argv.indexOf('--source') + 1]) : null;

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

// The clause is tempered: it may span lines inside braces, but it can never
// cross another `from`. Without that guard a multi-line import list swallows
// the following statement and steals its symbols, which makes a perfectly
// valid import look like it needs symbols its target does not have.
const IMPORT_RE = /(?:import|export)\s+(?:type\s+)?((?:(?!\bfrom\b)[\s\S])*?)\s*from\s*(['"])(\.[^'"]+)\2/g;
const SIDE_EFFECT_RE = /(?:import|export)\s*(['"])(\.[^'"]+)\1/g;
const DYNAMIC_RE = /(?:import|require)\s*\(\s*(['"])(\.[^'"]+)\1\s*\)/g;

function parseSymbols(clause) {
  const names = [];
  const braced = /\{([\s\S]*?)\}/.exec(clause);
  if (braced) {
    for (const part of braced[1].split(',')) {
      // Trim first: an inline `type` modifier (`import { a, type B }`) only
      // detaches from the name after the surrounding space is gone.
      const text = part.trim().replace(/^type\s+/, '').replace(/\s+as\s+[\w$]+$/, '').trim();
      if (text) names.push(text);
    }
    return names;
  }
  const star = /\*\s+as\s+([\w$]+)/.exec(clause);
  if (star) return ['*'];
  const plain = /^\s*([\w$]+)\s*(?:,|$)/.exec(clause);
  // A bare `import X from '...'` binds the module's DEFAULT export; the proof
  // is satisfied by `export default`, not by a symbol with that local name.
  if (plain) return ['default'];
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

const sourceIndex = new Map();
if (SOURCE) {
  const sourceFiles = walk(SOURCE, []);
  for (const file of sourceFiles) {
    const base = path.basename(file);
    if (!sourceIndex.has(base)) sourceIndex.set(base, []);
    sourceIndex.get(base).push({
      path: file,
      rel: path.relative(SOURCE, file).replace(/\\/g, '/'),
      source: 'dir',
    });
  }
  console.log(`SOURCE_TREE ${SOURCE} (${sourceFiles.length} files indexed)`);
}

/** True when the candidate's path carries the directory identity contiguously. */
function keepsDirIdentity(candidate, identity) {
  const rel = (candidate.rel || path.relative(candidate.source === 'tree' ? ROOT : SOURCE || REPO, candidate.path).replace(/\\/g, '/')).replace(/^src\//, '');
  const segments = rel.replace(EXT_RE, '').split('/');
  if (segments[segments.length - 1] === 'index') segments.pop();
  const dir = segments.slice(0, -1);
  for (let start = 0; start + identity.length <= dir.length; start += 1) {
    let match = true;
    for (let offset = 0; offset < identity.length; offset += 1) {
      if (dir[start + offset] !== identity[offset]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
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
  for (const hit of sourceIndex.get(`${wanted}.ts`) || []) if (!out.some((c) => c.path === hit.path)) out.push(hit);
  for (const hit of sourceIndex.get(`${wanted}.tsx`) || []) if (!out.some((c) => c.path === hit.path)) out.push(hit);
  if (wanted === 'index') {
    const dirName = path.basename(path.dirname(spec));
    for (const hit of refIndex.get(`${dirName}.ts`) || []) if (!out.some((c) => c.path === hit.path)) out.push(hit);
  }
  const isIndexSpec = path.basename(spec).replace(EXT_RE, '') === 'index';
  let filtered = isIndexSpec ? out.filter((candidate) => indexDirMatches(spec, candidate)) : out;

  // Structure exclusion: when the specifier names a directory identity, a
  // candidate that carries that identity is the home the importer declared.
  // If any such candidate exists, the rest are stale copies under a different
  // structure and must not be chosen — this is what keeps a restoration at
  // the canonical structure instead of pulling a parallel tree in.
  const identity = dirOfSpec(spec);
  if (identity.length > 0 && filtered.length > 1) {
    const keepsIdentity = filtered.filter((candidate) => keepsDirIdentity(candidate, identity));
    if (keepsIdentity.length > 0) filtered = keepsIdentity;
  }
  if (filtered.length > 0) return filtered;
  return symbolSearchCandidates(spec, symbols);
}

/**
 * Contract-first search for a renamed module: find every file that exports the
 * symbols the importer names, then let the same proof and ambiguity rules
 * decide. Never returns a guess — only proven modules. Searches the repaired
 * tree itself first (a stale specifier may simply point at the wrong sibling),
 * then the source tree, then the refs.
 */
let treeExportIndex = null;
function buildTreeExportIndex() {
  if (treeExportIndex) return treeExportIndex;
  treeExportIndex = new Map();
  for (const file of treeFiles) {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const name of exportedNames(text)) {
      if (!treeExportIndex.has(name)) treeExportIndex.set(name, []);
      treeExportIndex.get(name).push({ path: file, rel: path.relative(ROOT, file).replace(/\\/g, '/'), source: 'tree' });
    }
  }
  return treeExportIndex;
}

function exportedNames(text) {
  const names = new Set();
  const declRe = /export\s+(?:declare\s+)?(?:abstract\s+)?(?:const|let|var|class|interface|type|enum|function|async function)\s+([\w$]+)/g;
  let m;
  while ((m = declRe.exec(text)) !== null) names.add(m[1]);
  const namedRe = /export\s*\{([^}]*)\}/g;
  while ((m = namedRe.exec(text)) !== null) {
    for (const part of m[1].split(',')) {
      const name = part.trim().replace(/^type\s+/, '').replace(/\s+as\s+[\w$]+$/, '').trim();
      if (name) names.add(name);
    }
  }
  return names;
}

function symbolSearchCandidates(spec, symbols) {
  const meaningful = symbols.filter((symbol) => symbol !== '*');
  if (meaningful.length === 0) return [];
  const hits = [];
  const seen = new Set();

  const treeHits = buildTreeExportIndex().get(meaningful[0]) || [];
  for (const hit of treeHits) {
    if (seen.has(hit.path)) continue;
    seen.add(hit.path);
    hits.push(hit);
  }

  if (SOURCE) {
    for (const [base, entries] of sourceIndex) {
      for (const entry of entries) {
        if (seen.has(entry.path)) continue;
        const text = readModule(entry);
        if (text === null) continue;
        if (exportedNames(text).has(meaningful[0])) {
          seen.add(entry.path);
          hits.push(entry);
        }
      }
      if (hits.length >= 40) break;
    }
  }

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
      if (seen.has(filePath)) continue;
      seen.add(filePath);
      hits.push({ path: filePath, rel, source: ref });
    }
    if (hits.length >= 40) break;
  }
  return hits.slice(0, 40);
}

/* ----------------------------------- proof ----------------------------------- */

const exportCache = new Map();

function readModule(candidate) {
  if (candidate.source === 'tree' || candidate.source === 'dir') {
    try {
      return fs.readFileSync(candidate.path, 'utf8');
    } catch {
      return null;
    }
  }
  try {
    return execFileSync('git', ['-C', REPO, 'show', `${candidate.source}:${candidate.rel}`], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  } catch {
    return null;
  }
}

function exportsOf(candidate, depth = 0) {
  const key = `${candidate.source}:${candidate.rel || candidate.path}:${depth}`;
  if (exportCache.has(key)) return exportCache.get(key);
  const text = readModule(candidate);
  if (text === null) {
    exportCache.set(key, null);
    return null;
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
  // Named re-exports are contracts too: `export type { A, B } from './x.js'`
  // promises A and B, and the promise is honored by the module it points at.
  if (/export\s*(?:type\s*)?\{[^}]*\}\s*from/.test(text) && depth < 2) {
    const reExportRe = /export\s*(?:type\s*)?\{([^}]*)\}\s*from\s*(['"])(\.[^'"]+)\2/g;
    while ((m = reExportRe.exec(text)) !== null) {
      const promised = m[1].split(',').map((part) => part.trim().replace(/^type\s+/, '').replace(/\s+as\s+[\w$]+$/, '').trim()).filter(Boolean);
      const dir = candidate.source === 'tree' ? path.dirname(candidate.path) : path.dirname(path.join(REPO, candidate.rel));
      const resolved = path.resolve(dir, m[3]).replace(EXT_RE, '.ts');
      const sub = { path: resolved, rel: path.relative(REPO, resolved).replace(/\\/g, '/'), source: candidate.source };
      const subExports = exportsOf(sub, depth + 1);
      if (subExports) for (const name of promised) if (subExports.has(name)) names.add(name);
    }
  }
  if (/export\s+default\b/.test(text)) names.add('default');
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

/**
 * Neighborhood affinity: an importer knows where it lives, so a candidate that
 * extends the importer's own path prefix is the better home. This resolves
 * duplication produced by a mid-move tree (the same module present under both
 * the stale flat structure and the layered one) without any hardcoded layer
 * names — the layered structure is simply the one the importers themselves
 * sit in.
 */
function importerAffinity(relFile, candidate) {
  const importerSegments = relFile.split('/');
  const rel = candidate.rel || path.relative(candidate.source === 'tree' ? ROOT : SOURCE || REPO, candidate.path).replace(/\\/g, '/');
  const candidateSegments = rel.split('/');
  let shared = 0;
  for (let i = 0; i < Math.min(importerSegments.length, candidateSegments.length); i += 1) {
    if (importerSegments[i] === candidateSegments[i]) shared += 1;
    else break;
  }
  return shared;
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
  let score = shared + (wanted.length === candidateDir.length && shared === wanted.length ? 1 : 0);

  // Structure fidelity is decisive: when the specifier names a directory
  // identity (presentation/cli/hud), a module that keeps that identity in its
  // path wins over a copy that merely shares the filename somewhere else
  // (cli/hud). This is what keeps a restoration at the canonical structure
  // instead of scattering copies across a stale one.
  if (wanted.length > 0) {
    for (let start = 0; start + wanted.length <= candidateDir.length; start += 1) {
      let contiguous = true;
      for (let offset = 0; offset < wanted.length; offset += 1) {
        if (candidateDir[start + offset] !== wanted[offset]) {
          contiguous = false;
          break;
        }
      }
      if (contiguous) {
        score += 100;
        break;
      }
    }
  }
  return score;
}

/**
 * Re-expresses every relative specifier of a module that is being placed at a
 * different path, so the file's own imports keep pointing at the same modules
 * it always did. Exact arithmetic, not a guess: resolve against the old
 * location, re-express against the new one.
 */
function relocateSpecifiers(content, fromPath, toPath) {
  if (path.resolve(fromPath) === path.resolve(toPath)) return content;
  const fromDir = path.dirname(fromPath);
  const toDir = path.dirname(toPath);
  return content.replace(/((['"])(\.[^'"]+)\2)/g, (full, _quoted, quote, spec) => {
    if (!spec.startsWith('.')) return full;
    const absolute = path.resolve(fromDir, spec).replace(EXT_RE, '.ts');
    const relative = path.relative(toDir, absolute).replace(/\\/g, '/');
    return `${quote}${relative}${quote}`;
  });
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
    if (DEBUG && entry.spec.includes(DEBUG)) {
      console.log(`DEBUG ${entry.relFile} :: ${entry.spec}`);
      console.log(`  symbols=${JSON.stringify(entry.symbols)}`);
      const all = candidatesFor(entry.spec, entry.symbols);
      for (const candidate of all) {
        const verdict = provesSymbols(candidate, entry.symbols);
        console.log(`  cand ${candidate.source}:${candidate.rel || path.relative(ROOT, candidate.path).replace(/\\/g, '/')} -> ${verdict.ok ? 'PROVEN' : `FAIL(${verdict.reason})`} score=${similarity(entry.spec, candidate) + 10 * importerAffinity(entry.relFile, candidate) + (candidate.source === 'tree' ? 1000 : 0)}`);
      }
    }
    const candidates = candidatesFor(entry.spec, entry.symbols);
    const proven = candidates
      .map((candidate) => ({ candidate, proof: provesSymbols(candidate, entry.symbols) }))
      .filter((item) => item.proof.ok)
      // One module, many sources: keep the first occurrence of each module
      // identity (its path relative to its own root) so the same file reached
      // through the tree, a source dir and a ref is not counted as a tie.
      .filter((item, index, all) => {
        // Module identity is its path within its own tree, with the `src/`
        // prefix normalized away: the same module reached through the tree, a
        // source dir rooted at src/, and a ref rooted at the repo is ONE
        // module, not a three-way tie.
        const identityOf = (one) => (one.candidate.rel || path.relative(one.candidate.source === 'tree' ? ROOT : SOURCE || REPO, one.candidate.path).replace(/\\/g, '/')).replace(/^src\//, '');
        return all.findIndex((other) => identityOf(other) === identityOf(item)) === index;
      })
      .sort((left, right) => {
        // What the project already carries outranks an identical copy reached
        // through a ref or a source tree: the repo's own module is the
        // canonical one by definition.
        const own = (item) => (item.candidate.source === 'tree' ? 1000 : 0);
        const score = (item) => own(item) + similarity(entry.spec, item.candidate) + 10 * importerAffinity(entry.relFile, item.candidate);
        return score(right) - score(left);
      });
    if (proven.length === 0) {
      const reasons = candidates.slice(0, 2).map((c) => `${c.source}:${c.rel || path.basename(c.path)} (${provesSymbols(c, entry.symbols).reason})`);
      residue.push(`${entry.relFile} :: ${entry.spec} — no proven target${reasons.length ? `; closest: ${reasons.join(' | ')}` : '; no basename match'}`);
      continue;
    }
    const scoreOf = (item) =>
      (item.candidate.source === 'tree' ? 1000 : 0)
      + similarity(entry.spec, item.candidate)
      + 10 * importerAffinity(entry.relFile, item.candidate);
    // A repo may legitimately carry the same module twice — the shared kernel
    // copy and a vendored copy nested inside a bundled app. The shallower
    // path is the kernel one; depth is the last, generic tiebreaker.
    const depthOf = (item) => ((item.candidate.rel || path.relative(item.candidate.source === 'tree' ? ROOT : SOURCE || REPO, item.candidate.path).replace(/\\/g, '/')).match(/\//g) || []).length;
    const better = (left, right) => {
      const delta = scoreOf(right) - scoreOf(left);
      if (delta !== 0) return delta;
      return depthOf(left) - depthOf(right);
    };
    proven.sort(better);
    const best = proven[0];
    const tie = proven.length > 1 && better(best, proven[1]) === 0;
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
    // Content comes from the proven module; location comes from the importer's
    // declaration. A module brought from outside (a ref or a source tree) is
    // always written INSIDE the tree being repaired, at the path the importer
    // declares, with its own specifiers re-expressed — the authoring depth of
    // the source copy is irrelevant once the importer says where it lives.
    // Nothing outside the target tree is ever written.
    const impliedTs = `${path.resolve(path.dirname(action.entry.file), action.entry.spec).replace(EXT_RE, '')}.ts`;
    const writePath = target.source === 'tree' ? target.path : impliedTs;
    if (target.source !== 'tree') {
      fs.mkdirSync(path.dirname(writePath), { recursive: true });
      fs.writeFileSync(writePath, relocateSpecifiers(readModule(target), target.path, writePath), 'utf8');
    }
    const newSpec = path.relative(path.dirname(action.entry.file), writePath).replace(/\\/g, '/').replace(EXT_RE, '.js');
    let text = fs.readFileSync(action.entry.file, 'utf8');
    const quoted = new RegExp(`(['"])${action.entry.spec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`, 'g');
    text = text.replace(quoted, (_full, quote) => `${quote}${newSpec}${quote}`);
    fs.writeFileSync(action.entry.file, text, 'utf8');
    applied += 1;
    const moved = path.resolve(writePath) !== path.resolve(target.path) ? ` (relocated from ${target.rel || path.basename(target.path)})` : '';
    console.log(`  APPLIED ${action.entry.relFile} :: ${action.entry.spec} -> ${newSpec} [${action.proof.reason}]${moved}`);
  }
  console.log(`PASS ${pass}: applied ${applied}, residue ${residue.length}`);
  for (const line of residue) console.log(`  RESIDUE ${line}`);
  if (applied === 0) break;
}
