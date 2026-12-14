'use strict';

/**
 * Runtime path resolver for compiled `dist/` entrypoints.
 *
 * TypeScript `paths` map `@zavorth/*` → `src/*` at typecheck time, but Node
 * does not honor tsconfig paths. Preload this hook before loading dist:
 *
 *   node -r ./scripts/register-zavorth-paths.cjs dist/src/host.js
 *   node -r ./scripts/register-zavorth-paths.cjs dist/src/index.js
 *
 * Also used by the host supervisor when forking a .js worker.
 */

const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const projectRoot = path.resolve(__dirname, '..');

/** @type {Record<string, string>} */
const ALIAS_ROOTS = {
  '@zavorth/logger': 'logger',
  '@zavorth/config': 'shared/config',
  '@zavorth/i18n': 'i18n',
  '@zavorth/services': 'services',
  '@zavorth/contracts': 'contracts',
  '@zavorth/runtime': 'runtime',
  '@zavorth/domain': 'domain',
  '@zavorth/security': 'security',
  '@zavorth/storage': 'storage',
  '@zavorth/providers': 'providers',
  '@zavorth/adapters': 'adapters',
  '@zavorth/skills': 'skills',
  '@zavorth/connectors-core': 'core',
  '@zavorth/agent': 'agent',
  '@zavorth/autonomy': 'autonomy',
  '@zavorth/canvas': 'canvas',
  '@zavorth/application': 'application',
  '@zavorth/infrastructure': 'infrastructure',
  '@zavorth/presentation': 'presentation',
  '@zavorth/mesh': 'mesh',
  '@zavorth/hardware': 'hardware',
  '@zavorth/agents': 'agents',
  '@': 'ai-gateway',
};

function preferDistOrSrc(relDir) {
  const distDir = path.join(projectRoot, 'dist', 'src', relDir);
  // File aliases (e.g. @zavorth/logger -> src/logger.ts) compile to
  // dist/src/<name>.js, so the extensionless path alone must not rule out
  // the compiled tree.
  if (fs.existsSync(distDir) || fs.existsSync(`${distDir}.js`)) {
    return distDir;
  }
  return path.join(projectRoot, 'src', relDir);
}

function candidateFiles(basePath) {
  const candidates = [];
  if (basePath.endsWith('.js') || basePath.endsWith('.cjs') || basePath.endsWith('.mjs')) {
    candidates.push(basePath);
  } else {
    candidates.push(`${basePath}.js`, path.join(basePath, 'index.js'), basePath);
  }
  return candidates;
}

function resolveCorePackage(request) {
  const coreDistRoot = path.join(projectRoot, 'packages', 'zavorth-core', 'dist');
  if (request === '@zavorth/core') {
    const entry = path.join(coreDistRoot, 'index.cjs');
    return fs.existsSync(entry) ? entry : null;
  }
  const rest = request.slice('@zavorth/core/'.length).replace(/\.js$/, '');
  for (const candidate of [
    path.join(coreDistRoot, rest, 'index.cjs'),
    path.join(coreDistRoot, `${rest}.cjs`),
  ]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function resolveAlias(request) {
  if (request === '@zavorth/core' || request.startsWith('@zavorth/core/')) {
    const resolvedCore = resolveCorePackage(request);
    if (resolvedCore) {
      return resolvedCore;
    }
  }
  for (const [prefix, relDir] of Object.entries(ALIAS_ROOTS)) {
    if (request !== prefix && !request.startsWith(`${prefix}/`)) {
      continue;
    }
    const root = preferDistOrSrc(relDir);
    if (request === prefix) {
      // Bare alias: may map to a single file (e.g. src/logger.ts) or a
      // directory index (e.g. src/config/index.ts).
      for (const candidate of [`${root}.js`, path.join(root, 'index.js')]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate;
        }
      }
      continue;
    }
    const rest = request.slice(prefix.length + 1);
    for (const candidate of candidateFiles(path.join(root, rest))) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
  }
  return null;
}

const originalResolveFilename = Module._resolveFilename;
Module._resolveFilename = function zavorthResolveFilename(request, parent, isMain, options) {
  if (typeof request === 'string' && (request.startsWith('@zavorth/') || request.startsWith('@/'))) {
    const resolved = resolveAlias(request);
    if (resolved) {
      return resolved;
    }
  }
  return originalResolveFilename.call(this, request, parent, isMain, options);
};

module.exports = {
  projectRoot,
  resolveAlias,
  ALIAS_ROOTS,
};
