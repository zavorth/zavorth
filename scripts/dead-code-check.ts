/**
 * Dead Code & Unused Import Scanner (AST-based).
 *
 * Scans every .ts/.tsx file under src/ using the TypeScript compiler API with
 * per-file SourceFile parsing (no full Program) so memory stays bounded on the
 * ~8 GB target machine.
 *
 * Reports three categories, each with file:line:
 *   - unused-export      exported named value symbol never referenced anywhere
 *   - unreferenced-type  exported type/interface/enum never referenced anywhere
 *   - dead-import        imported binding never used inside its own file
 *
 * Deliberate modelling choices (all biased against false positives):
 *   - Pure re-export barrels (files whose top-level statements are only
 *     re-exports) are never flagged: their public surface IS the re-exports,
 *     and external consumers (CLI launchers, dynamic tooling) cannot be
 *     resolved statically.
 *   - `export * from` chains transitively mark the target module's named
 *     exports referenced (bounded fixpoint). A star target is referenced even
 *     if the barrel itself has no visible static consumer.
 *   - Namespace imports (`import * as X`) and namespace re-exports
 *     (`export * as X`) mark the module's whole export surface referenced.
 *   - tsconfig `@zavorth/*` path aliases and `.js`-suffixed specifiers resolve
 *     onto real src/ files.
 *
 * CLI contract (preserved from the previous implementation):
 *   --json            emit the JSON report instead of the human summary
 *   --strict          exit 1 when violations exceed the threshold
 *   --threshold=N     allowed violation count (default 0)
 *   --root=<path>     scan a non-repo root; used by self-tests only
 *
 * Exit code: 1 only when status === 'failed'.
 */

import fs from 'node:fs';
import path from 'node:path';
import * as ts from 'typescript';

type ExportKind = 'function' | 'class' | 'type' | 'interface' | 'const' | 'enum' | 'default';

type ExportEntry = { name: string; file: string; line: number; kind: ExportKind };

type ImportEntry = {
  /** Local binding inside the importing file (after any `as` alias). */
  localName: string;
  /** Name the source module exports (pre-alias), or '' for default imports. */
  fromName: string;
  /** True for `import * as X`. */
  isNamespace: boolean;
  sourceFile: string;
  moduleSpecifier: string;
  resolvedModule: string | null;
  line: number;
};

type ReExportEntry = {
  file: string;
  kind: 'star' | 'named';
  exportedName?: string;
  fromName?: string;
  targetModule: string | null;
};

type DeadCodeItem = {
  type: 'unused-export' | 'unreferenced-type' | 'dead-import';
  name: string;
  file: string;
  line: number;
};

type DeadCodeReport = {
  generatedAt: string;
  workspaceRoot: string;
  summary: {
    status: 'passed' | 'failed' | 'advisory';
    totalExports: number;
    totalImports: number;
    totalTypes: number;
    unusedExports: number;
    unreferencedTypes: number;
    deadImports: number;
  };
  violations: DeadCodeItem[];
};

const SKIP_DIRS = new Set(['node_modules', 'dist', 'dist-ops', '.next', 'coverage', '.git', 'out', 'build']);

// Reporting exclusions (files are still parsed). Public surface consumed by
// external tooling that static analysis cannot resolve.
const REPORT_EXCLUDED_PREFIXES = [
  { prefix: 'src/sdk/', reason: 'public SDK surface, external consumers' },
];

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) files.push(...walk(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      files.push(full);
    }
  }
  return files;
}

function toRel(root: string, absPath: string): string {
  return path.relative(root, absPath).replace(/\\/g, '/');
}

// --- Module resolution ------------------------------------------------------

const ALIASES: Array<{ prefix: string; target: string }> = [
  { prefix: '@zavorth/services', target: 'src/services' },
  { prefix: '@zavorth/contracts', target: 'src/contracts' },
  { prefix: '@zavorth/config', target: 'src/config' },
  { prefix: '@zavorth/runtime', target: 'src/runtime' },
  { prefix: '@zavorth/domain', target: 'src/domain' },
  { prefix: '@zavorth/application', target: 'src/application' },
  { prefix: '@zavorth/infrastructure', target: 'src/infrastructure' },
  { prefix: '@zavorth/presentation', target: 'src/presentation' },
  { prefix: '@zavorth/security', target: 'src/security' },
  { prefix: '@zavorth/storage', target: 'src/storage' },
  { prefix: '@zavorth/providers', target: 'src/providers' },
  { prefix: '@zavorth/adapters', target: 'src/adapters' },
  { prefix: '@zavorth/skills', target: 'src/skills' },
  { prefix: '@zavorth/core', target: 'packages/zavorth-core/src' },
  { prefix: '@zavorth/connectors-core', target: 'src/core' },
  { prefix: '@zavorth/agent', target: 'src/agent' },
  { prefix: '@zavorth/autonomy', target: 'src/autonomy' },
  { prefix: '@zavorth/canvas', target: 'src/canvas' },
  { prefix: '@zavorth/mesh', target: 'src/mesh' },
  { prefix: '@zavorth/hardware', target: 'src/hardware' },
  { prefix: '@zavorth/agents', target: 'src/agents' },
  { prefix: '@zavorth/types', target: 'src/types.d.ts' },
];

function candidateFiles(baseNoExt: string): string[] {
  return [
    baseNoExt + '.ts',
    baseNoExt + '.tsx',
    baseNoExt,
    path.join(baseNoExt, 'index.ts'),
    path.join(baseNoExt, 'index.tsx'),
  ];
}

function resolveModule(root: string, sourceFile: string, specifier: string): string | null {
  if (specifier.startsWith('.')) {
    const base = path
      .resolve(path.dirname(path.join(root, sourceFile)), specifier)
      .replace(/\.(js|jsx)$/, '');
    for (const c of candidateFiles(base)) {
      if (fs.existsSync(c)) return toRel(root, c);
    }
    return null;
  }
  if (specifier.startsWith('@zavorth/')) {
    const noJs = specifier.replace(/\.(js|jsx)$/, '');
    for (const { prefix, target } of ALIASES) {
      if (noJs === prefix || noJs.startsWith(prefix + '/')) {
        const rest = noJs.slice(prefix.length).replace(/^\//, '');
        const base = path.join(root, target, rest);
        for (const c of candidateFiles(base)) {
          if (fs.existsSync(c)) return toRel(root, c);
        }
        return null;
      }
    }
  }
  return null;
}

// --- AST extraction ---------------------------------------------------------

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return !!mods && mods.some((m) => m.kind === kind);
}

function bindingNames(name: ts.BindingName, into: string[]): void {
  if (ts.isIdentifier(name)) {
    into.push(name.text);
    return;
  }
  for (const el of name.elements) {
    if (ts.isBindingElement(el)) bindingNames(el.name, into);
  }
}

/** Identifiers in declaration-name position are declarations, not usages. */
function isDeclarationName(node: ts.Identifier): boolean {
  const p = node.parent;
  return (
    (ts.isVariableDeclaration(p) && p.name === node) ||
    ((ts.isFunctionDeclaration(p) || ts.isClassDeclaration(p) ||
      ts.isInterfaceDeclaration(p) || ts.isTypeAliasDeclaration(p) ||
      ts.isEnumDeclaration(p) || ts.isEnumMember(p) || ts.isModuleDeclaration(p)) &&
      (p as { name?: ts.Node }).name === node) ||
    (ts.isParameter(p) && p.name === node) ||
    (ts.isImportSpecifier(p) && p.name === node) ||
    (ts.isExportSpecifier(p) && p.name === node) ||
    (ts.isPropertyAssignment(p) && p.name === node) ||
    (ts.isPropertySignature(p) && p.name === node) ||
    (ts.isPropertyAccessExpression(p) && p.name === node) ||
    (ts.isMethodDeclaration(p) && p.name === node) ||
    (ts.isGetAccessorDeclaration(p) && p.name === node) ||
    (ts.isSetAccessorDeclaration(p) && p.name === node) ||
    (ts.isPropertyDeclaration(p) && p.name === node)
  );
}

type Extraction = {
  exports: ExportEntry[];
  imports: ImportEntry[];
  reexports: ReExportEntry[];
  usedIdentifiers: Set<string>;
  isPureBarrel: boolean;
};

function extract(root: string, fileRef: string, content: string): Extraction {
  const src = ts.createSourceFile(fileRef, content, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const rel = toRel(root, path.resolve(root, fileRef));
  const exports: ExportEntry[] = [];
  const imports: ImportEntry[] = [];
  const reexports: ReExportEntry[] = [];
  const usedIdentifiers = new Set<string>();
  let sawStatement = false;
  let onlyReExports = true;

  const lineOf = (node: ts.Node) => src.getLineAndCharacterOfPosition(node.getStart(src)).line + 1;
  const pushExport = (name: string, kind: ExportKind, node: ts.Node) =>
    exports.push({ name, file: rel, line: lineOf(node), kind });

  for (const stmt of src.statements) {
    sawStatement = true;

    if (ts.isExportDeclaration(stmt)) {
      const from = stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier) ? stmt.moduleSpecifier.text : null;
      if (!from) {
        // Local named export list: `export { X } from` is the re-export branch;
        // without a specifier this is `export { X }` of local symbols.
        onlyReExports = false;
        if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
          for (const el of stmt.exportClause.elements) {
            usedIdentifiers.add((el.propertyName ?? el.name).text);
            pushExport(el.name.text, el.isTypeOnly ? 'type' : 'const', el);
          }
        }
        continue;
      }
      const resolved = resolveModule(root, rel, from);
      const clause = stmt.exportClause;
      if (!clause || ts.isNamespaceExport(clause)) {
        reexports.push({ file: rel, kind: 'star', targetModule: resolved });
        continue;
      }
      if (ts.isNamedExports(clause)) {
        for (const el of clause.elements) {
          reexports.push({
            file: rel,
            kind: 'named',
            exportedName: el.name.text,
            fromName: (el.propertyName ?? el.name).text,
            targetModule: resolved,
          });
        }
      }
      continue;
    }

    if (ts.isImportDeclaration(stmt)) {
      const spec = stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier) ? stmt.moduleSpecifier.text : null;
      if (!spec) continue;
      const resolved = resolveModule(root, rel, spec);
      const clause = stmt.importClause;
      if (!clause) continue; // side-effect import preserves the module, no bindings
      const line = lineOf(stmt);
      if (clause.name) {
        imports.push({ localName: clause.name.text, fromName: 'default', isNamespace: false, sourceFile: rel, moduleSpecifier: spec, resolvedModule: resolved, line });
      }
      const nb = clause.namedBindings;
      if (nb && ts.isNamespaceImport(nb)) {
        imports.push({ localName: nb.name.text, fromName: '', isNamespace: true, sourceFile: rel, moduleSpecifier: spec, resolvedModule: resolved, line });
      } else if (nb && ts.isNamedImports(nb)) {
        for (const el of nb.elements) {
          imports.push({
            localName: el.name.text,
            fromName: (el.propertyName ?? el.name).text,
            isNamespace: false,
            sourceFile: rel,
            moduleSpecifier: spec,
            resolvedModule: resolved,
            line,
          });
        }
      }
      continue;
    }

    if (!hasModifier(stmt, ts.SyntaxKind.ExportKeyword)) {
      onlyReExports = false;
    }

    if (ts.isExportAssignment(stmt)) {
      pushExport('default', 'default', stmt);
      onlyReExports = false;
      continue;
    }

    if (!hasModifier(stmt, ts.SyntaxKind.ExportKeyword)) continue;

    const isDefault = hasModifier(stmt, ts.SyntaxKind.DefaultKeyword);
    if (ts.isFunctionDeclaration(stmt)) {
      pushExport(stmt.name ? stmt.name.text : 'default', isDefault || !stmt.name ? 'default' : 'function', stmt);
      continue;
    }
    if (ts.isClassDeclaration(stmt)) {
      pushExport(stmt.name ? stmt.name.text : 'default', isDefault || !stmt.name ? 'default' : 'class', stmt);
      continue;
    }
    if (ts.isInterfaceDeclaration(stmt)) { pushExport(stmt.name.text, 'interface', stmt); continue; }
    if (ts.isTypeAliasDeclaration(stmt)) { pushExport(stmt.name.text, 'type', stmt); continue; }
    if (ts.isEnumDeclaration(stmt)) { pushExport(stmt.name.text, 'enum', stmt); continue; }
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (isDefault) {
          pushExport('default', 'default', decl);
          continue;
        }
        const names: string[] = [];
        bindingNames(decl.name, names);
        for (const n of names) pushExport(n, 'const', decl);
      }
      continue;
    }
    if (ts.isModuleDeclaration(stmt)) {
      pushExport(ts.isIdentifier(stmt.name) ? stmt.name.text : 'default', 'type', stmt);
    }
  }

  const collect = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node)) return;
    if (ts.isIdentifier(node) && !isDeclarationName(node)) usedIdentifiers.add(node.text);
    ts.forEachChild(node, collect);
  };
  for (const stmt of src.statements) collect(stmt);

  // A pure barrel re-exports other modules and declares nothing of its own.
  // Files whose only statements are local exports (export const/type/...) are
  // NOT barrels; their exports still count as analyzable surface.
  return { exports, imports, reexports, usedIdentifiers, isPureBarrel: sawStatement && exports.length === 0 && reexports.length > 0 };
}

export type DeadCodeAnalysisOptions = {
  workspaceRoot: string;
  threshold?: number;
  strict?: boolean;
};

/**
 * Runs the full analysis for a given root and returns the structured report.
 * Kept free of console and process side effects so it can be asserted against
 * known-answer fixtures.
 */
export function analyzeDeadCode(options: DeadCodeAnalysisOptions): DeadCodeReport {
const workspaceRoot = options.workspaceRoot;
const sourceRoot = path.join(workspaceRoot, 'src');
const strict = options.strict ?? false;
const THRESHOLD = options.threshold ?? 0;

// --- Reference graph ---------------------------------------------------------

const allFiles = walk(sourceRoot);
const byFile = new Map<string, Extraction>();
const allExports: ExportEntry[] = [];
let totalExportCount = 0;
let totalImportCount = 0;

for (const filePath of allFiles) {
  const content = fs.readFileSync(filePath, 'utf8');
  const rel = toRel(workspaceRoot, filePath);
  const ext = extract(workspaceRoot, filePath, content);
  byFile.set(rel, ext);
  totalExportCount += ext.exports.length;
  totalImportCount += ext.imports.length;
  allExports.push(...ext.exports);
}

const typeKinds = new Set<ExportKind>(['type', 'interface', 'enum']);
const definedTypes = new Map<string, ExportEntry[]>();
for (const exp of allExports) {
  if (!typeKinds.has(exp.kind)) continue;
  const arr = definedTypes.get(exp.name) ?? [];
  arr.push(exp);
  definedTypes.set(exp.name, arr);
}

const namedRef = new Set<string>();
const allRef = new Set<string>();

// Seed: direct named/default imports mark a name; namespace imports/re-exports
// mark the module's whole surface.
for (const ext of byFile.values()) {
  for (const imp of ext.imports) {
    if (!imp.resolvedModule) continue;
    if (imp.isNamespace) allRef.add(imp.resolvedModule);
    else namedRef.add(`${imp.resolvedModule}:${imp.fromName}`);
  }
}

// Bounded fixpoint:
//  - namedRef F:X and F star-re-exports T  =>  namedRef T:X
//    (the Strangler-Fig barrel chain; exact at name granularity)
//  - namedRef F:X and F named-re-exports X from T  =>  namedRef T:fromName
//  - allRef F and F star-re-exports T  =>  allRef T
for (let pass = 0; pass < 8; pass++) {
  let changed = false;
  for (const [rel, ext] of byFile) {
    if (!ext.isPureBarrel && !allRef.has(rel)) continue;
    for (const r of ext.reexports) {
      if (r.kind === 'star' && r.targetModule && !allRef.has(r.targetModule)) {
        allRef.add(r.targetModule);
        changed = true;
      }
    }
  }
  const snapshot = [...namedRef];
  for (const key of snapshot) {
    const idx = key.indexOf(':');
    const file = key.slice(0, idx);
    const name = key.slice(idx + 1);
    const ext = byFile.get(file);
    if (!ext) continue;
    for (const r of ext.reexports) {
      if (!r.targetModule) continue;
      if (r.kind === 'star' && !namedRef.has(`${r.targetModule}:${name}`)) {
        namedRef.add(`${r.targetModule}:${name}`);
        changed = true;
      } else if (r.kind === 'named' && r.exportedName === name && r.fromName) {
        const tgt = `${r.targetModule}:${r.fromName}`;
        if (!namedRef.has(tgt)) { namedRef.add(tgt); changed = true; }
      }
    }
  }
  if (!changed) break;
}

function isExcludedFromReport(rel: string): boolean {
  return REPORT_EXCLUDED_PREFIXES.some((x) => rel.startsWith(x.prefix));
}

// --- Violations --------------------------------------------------------------

const violations: DeadCodeItem[] = [];

for (const exp of allExports) {
  if (isExcludedFromReport(exp.file)) continue;
  const ext = byFile.get(exp.file);
  if (!ext) continue;
  if (exp.name === 'default') continue;
  if (ext.isPureBarrel) continue;
  if (allRef.has(exp.file)) continue;
  if (namedRef.has(`${exp.file}:${exp.name}`)) continue;
  if (ext.usedIdentifiers.has(exp.name)) continue;
  if (typeKinds.has(exp.kind)) continue;
  violations.push({ type: 'unused-export', name: exp.name, file: exp.file, line: exp.line });
}

for (const [typeName, placements] of definedTypes) {
  for (const typed of placements) {
    if (isExcludedFromReport(typed.file)) continue;
    const ext = byFile.get(typed.file);
    if (!ext || ext.isPureBarrel) continue;
    if (allRef.has(typed.file)) continue;
    if (namedRef.has(`${typed.file}:${typeName}`)) continue;
    if (ext.usedIdentifiers.has(typeName)) continue;
    let usedElsewhere = false;
    for (const [otherFile, otherExt] of byFile) {
      if (otherFile === typed.file) continue;
      if (otherExt.usedIdentifiers.has(typeName)) { usedElsewhere = true; break; }
    }
    if (!usedElsewhere) {
      violations.push({ type: 'unreferenced-type', name: typeName, file: typed.file, line: typed.line });
    }
  }
}

for (const [rel, ext] of byFile) {
  if (isExcludedFromReport(rel)) continue;
  for (const imp of ext.imports) {
    if (!ext.usedIdentifiers.has(imp.localName)) {
      violations.push({ type: 'dead-import', name: imp.localName, file: imp.sourceFile, line: imp.line });
    }
  }
}

const unusedExports = violations.filter((v) => v.type === 'unused-export').length;
const unreferencedTypes = violations.filter((v) => v.type === 'unreferenced-type').length;
const deadImports = violations.filter((v) => v.type === 'dead-import').length;

const report: DeadCodeReport = {
  generatedAt: new Date().toISOString(),
  workspaceRoot,
  summary: {
    status: violations.length > THRESHOLD ? (strict ? 'failed' : 'advisory') : 'passed',
    totalExports: totalExportCount,
    totalImports: totalImportCount,
    totalTypes: definedTypes.size,
    unusedExports,
    unreferencedTypes,
    deadImports,
  },
  violations,
};

  return report;
}

export function runDeadCodeCheckCli(argv: string[]): number {
  const asJson = argv.includes('--json');
  const strict = argv.includes('--strict');
  const thresholdArg = argv.find((a) => a.startsWith('--threshold='));
  const threshold = thresholdArg ? parseInt(thresholdArg.split('=')[1], 10) : 0;
  const rootArg = argv.find((a) => a.startsWith('--root='));
  const workspaceRoot = rootArg ? path.resolve(rootArg.slice('--root='.length)) : process.cwd();

  const report = analyzeDeadCode({ workspaceRoot, threshold, strict });

  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('[dead-code] scanning for dead code in src/');
    console.log(`[dead-code] total exports: ${report.summary.totalExports}`);
    console.log(`[dead-code] total imports: ${report.summary.totalImports}`);
    console.log(`[dead-code] total types/interfaces: ${report.summary.totalTypes}`);
    console.log(`[dead-code] unused exports: ${report.summary.unusedExports}`);
    console.log(`[dead-code] unreferenced types: ${report.summary.unreferencedTypes}`);
    console.log(`[dead-code] dead imports: ${report.summary.deadImports}`);
    console.log(`[dead-code] threshold: ${threshold}`);

    if (report.violations.length > 0) {
      const grouped: Array<[DeadCodeItem['type'], DeadCodeItem[]]> = [
        ['unused-export', report.violations.filter((v) => v.type === 'unused-export')],
        ['unreferenced-type', report.violations.filter((v) => v.type === 'unreferenced-type')],
        ['dead-import', report.violations.filter((v) => v.type === 'dead-import')],
      ];
      for (const [type, items] of grouped) {
        if (items.length === 0) continue;
        console.log(`\n[dead-code] ${type} (${items.length}):`);
        for (const item of items.slice(0, 20)) {
          console.log(`  - ${item.file}:${item.line} ${item.name}`);
        }
        if (items.length > 20) {
          console.log(`  and ${items.length - 20} more`);
        }
      }
    }
  }

  return report.summary.status === 'failed' ? 1 : 0;
}

if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  process.exitCode = runDeadCodeCheckCli(process.argv.slice(2));
}
