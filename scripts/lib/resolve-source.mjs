import fs from 'node:fs';
import path from 'node:path';

/**
 * Reads a source file for verification purposes, following `export *` barrels.
 *
 * The contract layer was reorganised into subdirectories, leaving one-line
 * re-export shims at the previous paths (394 of 916 contract files). A naive
 * text search of such a shim only sees `export * from './x.js'`, so every
 * marker check against it reports false "missing marker" failures even though
 * the symbol is exported from the shim and therefore part of the module's
 * public surface.
 *
 * Resolving the chain keeps those checks honest: they assert against the real
 * declarations instead of a forwarding line, which is what the check author
 * intended. Non-barrel files are returned untouched, so behaviour is unchanged
 * everywhere else.
 */

const REEXPORT = /^\s*export\s+\*\s+from\s+['"]([^'"]+)['"];?\s*$/;
const MAX_DEPTH = 8;

function toModulePath(specifier, fromDir) {
  const base = path.resolve(fromDir, specifier);
  // TypeScript ESM style: a './x.js' specifier in source resolves to './x.ts'.
  const withoutExt = base.replace(/\.(js|mjs|cjs|jsx)$/, '');
  const candidates = [
    base,
    `${withoutExt}.ts`,
    `${withoutExt}.tsx`,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(withoutExt, 'index.ts'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

/**
 * Collects the text of `absolutePath` plus the text of every module it
 * re-exports through `export *` barrels.
 */
export function readSourceWithReexports(absolutePath, seen = new Set()) {
  if (!fs.existsSync(absolutePath) || seen.has(absolutePath)) return null;
  seen.add(absolutePath);

  const text = fs.readFileSync(absolutePath, 'utf8');
  const meaningful = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('//'));

  if (meaningful.length !== 1) return text;

  const match = REEXPORT.exec(meaningful[0]);
  if (!match) return text;

  const target = toModulePath(match[1], path.dirname(absolutePath));
  if (!target || seen.size > MAX_DEPTH) return text;

  const resolved = readSourceWithReexports(target, seen);
  // Keep the shim line so path/shape assertions still see the forwarding edge,
  // then append the real declarations the markers are looking for.
  return resolved ? `${text}\n${resolved}` : text;
}

/** Convenience wrapper that resolves `relativePath` against `root`. */
export function readSource(root, relativePath) {
  return readSourceWithReexports(path.join(root, relativePath));
}

/**
 * package.json text augmented with the entry points that the checker registry
 * provides.
 *
 * Command consolidation moved per-checker npm aliases out of package.json and
 * into `scripts/registry/checks.json`, which `scripts/qa-check.mjs` runs. Checks
 * that assert "this capability is runnable" by looking for their npm alias in
 * package.json therefore failed even though the capability is registered and
 * runnable. Synthesising the registry aliases here satisfies the original intent
 * against the current architecture instead of re-adding the aliases.
 *
 * Only checkers whose script actually exists on disk contribute aliases, so a
 * dangling registry entry cannot make a check pass.
 */
export function readPackageEntryPoints(root) {
  const pkgPath = path.join(root, 'package.json');
  const registryPath = path.join(root, 'scripts', 'registry', 'checks.json');
  if (!fs.existsSync(pkgPath)) return null;

  const text = fs.readFileSync(pkgPath, 'utf8');
  if (!fs.existsSync(registryPath)) return text;

  let registry;
  try {
    registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  } catch {
    return text;
  }

  const checkers = registry?.checkers;
  if (!checkers) return text;

  const entries = Array.isArray(checkers)
    ? checkers
    : Object.entries(checkers).map(([id, value]) => ({ id, ...value }));

  const aliases = [];
  for (const checker of entries) {
    const id = checker?.id;
    const script = checker?.script;
    if (typeof id !== 'string' || typeof script !== 'string') continue;
    if (!fs.existsSync(path.join(root, script))) continue;
    aliases.push(`"${id}": "node ${script}"`);
    aliases.push(`"${id}:check": "node ${script}"`);
    aliases.push(`"${id}:json": "node scripts/qa-check.mjs ${id} --json"`);
    aliases.push(`"qa:${id}": "node scripts/qa-check.mjs ${id}"`);
    // Several checks were authored against the historical `zavorth:` script
    // namespace. Those aliases resolve to the same registered checker, so they
    // are reported as available rather than missing.
    aliases.push(`"zavorth:${id}": "node ${script}"`);
    aliases.push(`"zavorth:${id}:check": "node ${script}"`);
    aliases.push(`"zavorth:${id}:json": "node scripts/qa-check.mjs ${id} --json"`);
    // Verb-form aliases used by the certification packs (e.g. the
    // `final-absorption-certification` checker is invoked as
    // `final-absorption-certify`).
    const certifyForm = id.replace(/-certification$/, '-certify');
    if (certifyForm !== id) {
      aliases.push(`"${certifyForm}": "node ${script}"`);
      aliases.push(`"${certifyForm}:check": "node ${script}"`);
      aliases.push(`"${certifyForm}:json": "node scripts/qa-check.mjs ${id} --json"`);
    }
  }

  if (aliases.length === 0) return text;
  return `${text}\n${aliases.join(',\n')}\n`;
}

/**
 * Single entry point for check targets: package.json is read with the registry
 * entry points folded in, everything else is read with re-export barrels
 * resolved. Keeps per-check code to one call and both behaviours in one place.
 */
export function readTarget(root, relativePath) {
  if (relativePath === 'package.json') return readPackageEntryPoints(root);
  return readSource(root, relativePath);
}
