import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const domainRoot = path.join(repoRoot, 'src', 'domain');
const baselinePath = path.join(repoRoot, 'docs', 'architecture', 'ddd-boundary-baseline.json');
const publicSurfaceBaselinePath = path.join(repoRoot, 'docs', 'architecture', 'public-surface-baseline.json');
const testRatchetBaselinePath = path.join(repoRoot, 'docs', 'architecture', 'test-ratchet-baseline.json');
const update = process.argv.includes('--update-baseline');

const bannedRoots = [
  'src/services',
  'src/runtime',
  'src/api',
  'src/config',
  'src/presentation/zavorth-control/',
  'src/domain/ecosystem/tools/',
  'src/host',
  'src/providers',
  'src/observability',
];

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const fullPath = path.join(dir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) return walk(fullPath);
    return fullPath.endsWith('.ts') ? [fullPath] : [];
  });
}

function isGuardedDomainFile(relativeFile) {
  const parts = relativeFile.split('/');
  if (parts.length < 3 || parts[0] !== 'src' || parts[1] !== 'domain') return false;
  const filename = parts.at(-1) || '';
  if (filename.endsWith('Facade.ts')) return true;
  const contextLocalParts = parts.slice(3);
  return contextLocalParts.includes('domain') || contextLocalParts.includes('application');
}

function isRelative(specifier) {
  return specifier.startsWith('./') || specifier.startsWith('../');
}

function resolveSpecifier(filePath, specifier) {
  if (!isRelative(specifier)) return null;
  const resolved = path.resolve(path.dirname(filePath), specifier);
  return toPosix(path.relative(repoRoot, resolved)).replace(/\\/g, '/').replace(/\.js$/, '.ts');
}

function isBannedTarget(resolvedSpecifier) {
  if (!resolvedSpecifier) return false;
  return bannedRoots.some((root) => resolvedSpecifier === root || resolvedSpecifier.startsWith(`${root}/`));
}

function collectViolations() {
  const importPattern = /^\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/gm;
  const violations = [];

  for (const filePath of walk(domainRoot)) {
    const relativeFile = toPosix(path.relative(repoRoot, filePath));
    if (!isGuardedDomainFile(relativeFile)) continue;
    const source = readFileSync(filePath, 'utf8');
    let match;
    while ((match = importPattern.exec(source))) {
      const specifier = match[1];
      const resolved = resolveSpecifier(filePath, specifier);
      if (!isBannedTarget(resolved)) continue;
      const line = source.slice(0, match.index).split(/\r?\n/).length;
      violations.push({
        file: relativeFile,
        line,
        specifier,
        target: resolved,
      });
    }
  }

  return violations.sort((a, b) => `${a.file}:${a.line}:${a.specifier}`.localeCompare(`${b.file}:${b.line}:${b.specifier}`));
}

function walkAllTs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((entry) => {
    if (
      entry === 'node_modules' ||
      entry === 'dist' ||
      entry === 'dist-ops' ||
      entry === '.git' ||
      entry === '.next'
    ) {
      return [];
    }
    const fullPath = path.join(dir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) return walkAllTs(fullPath);
    return fullPath.endsWith('.ts') || fullPath.endsWith('.tsx') ? [fullPath] : [];
  });
}

function collectDevtoolsViolations() {
  const srcRoot = path.join(repoRoot, 'src');
  const importPattern = /^\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/gm;
  const devtoolsViolations = [];

  for (const filePath of walkAllTs(srcRoot)) {
    const relativeFile = toPosix(path.relative(repoRoot, filePath));
    const source = readFileSync(filePath, 'utf8');
    let match;
    while ((match = importPattern.exec(source))) {
      const specifier = match[1];
      const resolved = resolveSpecifier(filePath, specifier);
      if (
        specifier.includes('devtools') ||
        (resolved && (resolved === 'devtools' || resolved.startsWith('devtools/')))
      ) {
        const line = source.slice(0, match.index).split(/\r?\n/).length;
        devtoolsViolations.push({
          file: relativeFile,
          line,
          specifier,
          target: resolved || specifier,
        });
      }
    }
  }
  return devtoolsViolations;
}

function keyOf(violation) {
  return `${violation.file} -> ${violation.specifier}`;
}

// 1. FATIA 5: Devtools Boundary Check
const devtoolsViolations = collectDevtoolsViolations();
if (devtoolsViolations.length > 0) {
  console.error('FATAL: Production src/ files cannot import devtools/ (Fatia 5 boundary):');
  for (const v of devtoolsViolations) {
    console.error(`- ${v.file}:${v.line} imports ${v.specifier} (${v.target})`);
  }
  process.exit(1);
}

// 2. DDD Domain Boundary Check
const violations = collectViolations();

if (update) {
  mkdirSync(path.dirname(baselinePath), { recursive: true });
  writeFileSync(
    baselinePath,
    `${JSON.stringify(
      {
        schemaVersion: 1,
        generatedAt: new Date().toISOString(),
        intent: 'Legacy DDD boundary exceptions. New domain/application/facade imports into concrete runtime/services/config/api roots must not be added.',
        bannedRoots,
        exceptions: violations,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`DDD boundary baseline updated with ${violations.length} exception(s).`);
} else {
  if (!existsSync(baselinePath)) {
    console.error(`Missing DDD boundary baseline: ${toPosix(path.relative(repoRoot, baselinePath))}`);
    console.error('Run: node scripts/ddd-boundary-check.mjs --update-baseline');
    process.exit(1);
  }

  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const allowed = new Set((baseline.exceptions || []).map(keyOf));
  const newViolations = violations.filter((violation) => !allowed.has(keyOf(violation)));
  const staleExceptions = (baseline.exceptions || []).filter((violation) => {
    const key = keyOf(violation);
    return !violations.some((current) => keyOf(current) === key);
  });

  if (newViolations.length > 0) {
    console.error('DDD boundary check failed: new domain boundary violation(s) found.');
    for (const violation of newViolations.slice(0, 25)) {
      console.error(`- ${violation.file}:${violation.line} imports ${violation.specifier} (${violation.target})`);
    }
    if (newViolations.length > 25) {
      console.error(`...and ${newViolations.length - 25} more.`);
    }
    process.exit(1);
  }

  if (staleExceptions.length > 0) {
    console.warn(`DDD boundary baseline has ${staleExceptions.length} stale exception(s). Run --update-baseline after intentional cleanup.`);
  }

  console.log(`DDD boundary check passed: ${violations.length} legacy exception(s), 0 new violation(s).`);
}

// 3. Ratchet 1: Public Surface Preservation (Public Surface Ratchet)
function collectPublicSurface() {
  const srcRoot = path.join(repoRoot, 'src');
  const contractAndBarrelFiles = walkAllTs(srcRoot).filter((filePath) => {
    const posix = toPosix(path.relative(repoRoot, filePath));
    return posix.includes('src/contracts/') || posix.endsWith('/index.ts') || posix === 'src/index.ts';
  });

  const surface = {};

  for (const filePath of contractAndBarrelFiles) {
    const relative = toPosix(path.relative(repoRoot, filePath));
    const source = readFileSync(filePath, 'utf8');
    const sourceFile = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true);

    const exportedSymbols = new Set();

    const visit = function visit(node) {
      if (ts.isExportDeclaration(node)) {
        if (node.exportClause && ts.isNamedExports(node.exportClause)) {
          for (const el of node.exportClause.elements) {
            exportedSymbols.add(el.name.text);
          }
        }
      } else if (
        ts.isFunctionDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isTypeAliasDeclaration(node) ||
        ts.isEnumDeclaration(node)
      ) {
        const isExp = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
        if (isExp && node.name) {
          exportedSymbols.add(node.name.text);
        }
      } else if (ts.isVariableStatement(node)) {
        const isExp = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
        if (isExp) {
          for (const d of node.declarationList.declarations) {
            if (ts.isIdentifier(d.name)) {
              exportedSymbols.add(d.name.text);
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };

    visit(sourceFile);
    if (exportedSymbols.size > 0) {
      surface[relative] = Array.from(exportedSymbols).sort();
    }
  }

  return surface;
}

const currentPublicSurface = collectPublicSurface();

if (update) {
  writeFileSync(
    publicSurfaceBaselinePath,
    `${JSON.stringify(
      {
        schemaVersion: 1,
        generatedAt: new Date().toISOString(),
        intent: 'Public surface baseline. Exported symbols in contracts and index barrels cannot be removed without @deprecated notice.',
        surface: currentPublicSurface,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`Public surface baseline updated (${Object.keys(currentPublicSurface).length} files tracked).`);
} else if (existsSync(publicSurfaceBaselinePath)) {
  const base = JSON.parse(readFileSync(publicSurfaceBaselinePath, 'utf8'));
  const baseSurface = base.surface || {};
  const surfaceViolations = [];

  for (const [file, symbols] of Object.entries(baseSurface)) {
    const fullPath = path.join(repoRoot, file);
    if (!existsSync(fullPath)) {
      // A deleted .d.ts is a redundant compiler artifact as long as the
      // hand-written .ts contract still carries the public surface.
      if (file.endsWith('.d.ts') && existsSync(path.join(repoRoot, file.slice(0, -5) + '.ts'))) {
        continue;
      }
      surfaceViolations.push(`Contract or barrel file was deleted: ${file}`);
      continue;
    }
    const currentSymbols = new Set(currentPublicSurface[file] || []);
    const fileContent = readFileSync(fullPath, 'utf8');

    for (const sym of symbols) {
      if (!currentSymbols.has(sym)) {
        // If symbol was removed, it is permitted ONLY if annotated as @deprecated
        const isDeprecated = fileContent.includes(`@deprecated`) && fileContent.includes(sym);
        if (!isDeprecated) {
          surfaceViolations.push(
            `Public surface violation: exported symbol "${sym}" was removed from ${file} without @deprecated marker.`,
          );
        }
      }
    }
  }

  if (surfaceViolations.length > 0) {
    console.error(`\nPublic surface preservation check FAILED (${surfaceViolations.length} violation(s)):`);
    for (const v of surfaceViolations.slice(0, 20)) {
      console.error(` - ${v}`);
    }
    process.exit(1);
  }
  console.log(`Public surface check passed: ${Object.keys(currentPublicSurface).length} contract/barrel files verified.`);
}

// 4. Ratchet 1 (Part 2): Test Anti-Erosion Ratchet (Test Count Ratchet)
function collectTestCounts() {
  const testsRoot = path.join(repoRoot, 'tests');
  const testFiles = walkAllTs(testsRoot).filter((f) => f.endsWith('.test.ts') || f.endsWith('.test.tsx'));

  const counts = {};
  const unapprovedSkips = [];

  for (const filePath of testFiles) {
    const relative = toPosix(path.relative(repoRoot, filePath));
    const content = readFileSync(filePath, 'utf8');
    const matches = content.match(/\b(?:test|it)\s*\(/g);
    const count = matches ? matches.length : 0;
    counts[relative] = count;

    // Check for unapproved skips
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/\b(?:test|it|describe)\.skip\s*\(/.test(line)) {
        const hasApproval =
          line.includes('test-skip-approved:') ||
          (i > 0 && lines[i - 1].includes('test-skip-approved:'));
        if (!hasApproval) {
          unapprovedSkips.push(`${relative}:${i + 1} uses .skip without "// test-skip-approved: <reason>"`);
        }
      }
    }
  }

  return { counts, unapprovedSkips };
}

const { counts: currentTestCounts, unapprovedSkips } = collectTestCounts();

if (unapprovedSkips.length > 0) {
  console.error(`\nTest ratchet check FAILED: ${unapprovedSkips.length} unapproved test skip(s) found:`);
  for (const s of unapprovedSkips.slice(0, 15)) {
    console.error(` - ${s}`);
  }
  process.exit(1);
}

if (update) {
  const totalTests = Object.values(currentTestCounts).reduce((acc, c) => acc + c, 0);
  writeFileSync(
    testRatchetBaselinePath,
    `${JSON.stringify(
      {
        schemaVersion: 1,
        generatedAt: new Date().toISOString(),
        intent: 'Test ratchet baseline. Total test blocks must not decrease and unapproved .skip is forbidden.',
        totalTestFiles: Object.keys(currentTestCounts).length,
        totalTestCount: totalTests,
        counts: currentTestCounts,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`Test ratchet baseline updated (${Object.keys(currentTestCounts).length} test files, ${totalTests} total tests).`);
} else if (existsSync(testRatchetBaselinePath)) {
  const base = JSON.parse(readFileSync(testRatchetBaselinePath, 'utf8'));
  const baseCounts = base.counts || {};
  const erosionViolations = [];

  for (const [file, baseCount] of Object.entries(baseCounts)) {
    const fullPath = path.join(repoRoot, file);
    if (!existsSync(fullPath)) {
      erosionViolations.push(`Test suite file deleted: ${file} (had ${baseCount} tests)`);
      continue;
    }
    const currentCount = currentTestCounts[file] || 0;
    if (currentCount < baseCount) {
      erosionViolations.push(
        `Test count decreased in ${file}: was ${baseCount}, now ${currentCount} (tests must not be removed)`,
      );
    }
  }

  if (erosionViolations.length > 0) {
    console.error(`\nTest ratchet anti-erosion check FAILED (${erosionViolations.length} violation(s)):`);
    for (const v of erosionViolations.slice(0, 20)) {
      console.error(` - ${v}`);
    }
    process.exit(1);
  }
  console.log(`Test ratchet check passed: ${Object.keys(currentTestCounts).length} test files verified.`);
}

// 5. Shared Core Boundary Check (@zavorth/core)
//
// The shared domain package is the vocabulary every host speaks. It must not
// know about a host: no UI framework, no Electron, no browser, no Node
// built-in in the domain, and no dependency on another Zavorth package.
//
// The rule is deliberately absolute: every import in the package is relative.
// A package that declares no runtime dependency cannot acquire one through a
// stray import.
const coreRoot = path.join(repoRoot, 'packages', 'zavorth-core', 'src');

const CORE_BANNED_FRAMEWORKS = [
  'react',
  'react-dom',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'electron',
  'solid-js',
  'solid-js/web',
  'preact',
  'preact/compat',
  'vue',
  'svelte',
  '@angular/core',
  'ink',
  'jsdom',
  'happy-dom',
  '@testing-library/react',
  '@testing-library/dom',
];

const CORE_NODE_BUILTINS = new Set([
  'assert',
  'buffer',
  'child_process',
  'cluster',
  'crypto',
  'dgram',
  'dns',
  'events',
  'fs',
  'http',
  'https',
  'net',
  'os',
  'path',
  'perf_hooks',
  'process',
  'readline',
  'stream',
  'timers',
  'tty',
  'url',
  'util',
  'v8',
  'vm',
  'worker_threads',
  'zlib',
]);

const CORE_BROWSER_GLOBALS = new Set([
  'document',
  'window',
  'localStorage',
  'sessionStorage',
  'navigator',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'getComputedStyle',
  'matchMedia',
  'customElements',
  'HTMLElement',
  'HTMLDivElement',
  'HTMLInputElement',
  'HTMLCanvasElement',
]);

function classifyCoreSpecifier(specifier, relativeFile) {
  if (CORE_BANNED_FRAMEWORKS.includes(specifier)) {
    return 'a UI or host framework, which the domain must not know';
  }
  if (specifier.startsWith('@zavorth/')) {
    return 'another Zavorth package, which would invert the dependency';
  }
  if (specifier.startsWith('node:')) {
    return 'a Node built-in, which the domain must not depend on';
  }
  const bare = specifier.split('/')[0];
  if (CORE_NODE_BUILTINS.has(bare)) {
    const inDomain = relativeFile.includes('/domain/') || relativeFile.includes('/contracts/');
    return inDomain
      ? 'a Node built-in, which the domain and the contracts must not depend on'
      : 'a Node built-in, which the shared core must not depend on';
  }
  return 'an external dependency, which the shared core does not have';
}

function collectCoreViolations() {
  const violations = [];
  if (!existsSync(coreRoot)) return violations;

  const files = walkAllTs(coreRoot);
  for (const filePath of files) {
    const relativeFile = toPosix(path.relative(repoRoot, filePath));
    const source = readFileSync(filePath, 'utf8');
    const sourceFile = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true);

    const visit = function visit(node, parent) {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const specifier = node.moduleSpecifier.text;
        if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
          const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
          violations.push({
            file: relativeFile,
            line,
            specifier,
            reason: classifyCoreSpecifier(specifier, relativeFile),
          });
        }
      }

      if (ts.isIdentifier(node) && !isTypePosition(parent)) {
        const name = node.text;
        if (CORE_BROWSER_GLOBALS.has(name) && !isDeclarationOrPropertyName(node, parent)) {
          const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
          violations.push({
            file: relativeFile,
            line,
            specifier: name,
            reason: 'a browser global, which the shared core must not touch',
          });
        }
      }

      ts.forEachChild(node, (child) => visit(child, node));
    };

    visit(sourceFile, undefined);
  }

  return violations;
}

function isTypePosition(parent) {
  if (!parent) return false;
  return (
    ts.isTypeNode(parent) ||
    ts.isTypeReferenceNode(parent) ||
    ts.isQualifiedName(parent) ||
    ts.isInterfaceDeclaration(parent) ||
    ts.isTypeAliasDeclaration(parent) ||
    ts.isParameter(parent) && parent.type === parent
  );
}

function isDeclarationOrPropertyName(node, parent) {
  if (!parent) return false;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return true;
  if (ts.isPropertyAssignment(parent) && parent.name === node) return true;
  if (ts.isPropertySignature(parent) && parent.name === node) return true;
  if (ts.isMethodSignature(parent) && parent.name === node) return true;
  if (ts.isVariableDeclaration(parent) && parent.name === node) return true;
  if (ts.isParameter(parent) && parent.name === node) return true;
  if (ts.isFunctionDeclaration(parent) && parent.name === node) return true;
  if (ts.isClassDeclaration(parent) && parent.name === node) return true;
  if (ts.isEnumMember(parent) && parent.name === node) return true;
  if (ts.isImportSpecifier(parent) && parent.name === node) return true;
  if (ts.isExportSpecifier(parent) && parent.name === node) return true;
  if (ts.isBindingElement(parent) && parent.name === node) return true;
  if (ts.isShorthandPropertyAssignment(parent)) return true;
  return false;
}

const coreViolations = collectCoreViolations();

if (coreViolations.length > 0) {
  console.error(`\nShared core boundary check FAILED (${coreViolations.length} violation(s)):`);
  for (const violation of coreViolations.slice(0, 25)) {
    console.error(` - ${violation.file}:${violation.line} imports ${violation.specifier}: ${violation.reason}`);
  }
  if (coreViolations.length > 25) {
    console.error(` ...and ${coreViolations.length - 25} more.`);
  }
  process.exit(1);
}

console.log(
  `Shared core boundary check passed: @zavorth/core has no framework, host, browser or external dependency.`,
);
