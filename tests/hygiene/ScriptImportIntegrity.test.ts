/**
 * Script import integrity: every relative module specifier declared by a file
 * under scripts/ must resolve to a real file. The hardening rounds repeatedly
 * found checkers and gates importing services that had been moved or deleted,
 * so the failure only surfaced when the script actually ran. This contract makes
 * the drift fail in CI instead.
 *
 * Only real import declarations are inspected (no string or template content),
 * and generated ambient declarations (*.d.ts) are out of scope.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root = path.resolve(__dirname, '../../');
const SCRIPTS_DIR = path.join(root, 'scripts');
const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.mjs', '.cjs', '.js'];

function collectScriptFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      collectScriptFiles(full, out);
      continue;
    }
    if (!SOURCE_EXTENSIONS.some((extension) => entry.name.endsWith(extension))) continue;
    if (entry.name.endsWith('.d.ts')) continue;
    out.push(full);
  }
  return out;
}

function resolveModuleFile(basePath: string): string | null {
  if (fs.existsSync(basePath) && fs.statSync(basePath).isFile()) return basePath;
  const extensionless = basePath.replace(/\.(ts|tsx|mts|cts|mjs|cjs|js)$/, '');
  const candidates = [
    ...SOURCE_EXTENSIONS.map((extension) => `${extensionless}${extension}`),
    ...SOURCE_EXTENSIONS.map((extension) => path.join(basePath, `index${extension}`)),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}

function relativeToRoot(file: string): string {
  return path.relative(root, file).replace(/\\/g, '/');
}

function moduleSpecifiers(file: string): string[] {
  const body = fs.readFileSync(file, 'utf8');
  const kind = file.endsWith('.tsx')
    ? ts.ScriptKind.TSX
    : file.endsWith('.ts')
      ? ts.ScriptKind.TS
      : ts.ScriptKind.JS;
  const source = ts.createSourceFile(file, body, ts.ScriptTarget.Latest, true, kind);
  const specifiers = new Set<string>();

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const specifier = node.moduleSpecifier;
      if (specifier && ts.isStringLiteral(specifier)) specifiers.add(specifier.text);
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [argument] = node.arguments;
      if (argument && ts.isStringLiteral(argument)) specifiers.add(argument.text);
    }
    ts.forEachChild(node, visit);
  };

  visit(source);
  return [...specifiers];
}

function namedImportBindings(file: string): Array<{ specifier: string; names: string[] }> {
  const body = fs.readFileSync(file, 'utf8');
  const kind = file.endsWith('.tsx')
    ? ts.ScriptKind.TSX
    : file.endsWith('.ts')
      ? ts.ScriptKind.TS
      : ts.ScriptKind.JS;
  const source = ts.createSourceFile(file, body, ts.ScriptTarget.Latest, true, kind);
  const bindings: Array<{ specifier: string; names: string[] }> = [];

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const namedBindings = node.importClause?.namedBindings;
      if (namedBindings && ts.isNamedImports(namedBindings)) {
        const names = namedBindings.elements.map((element) => element.name.text);
        if (names.length > 0) bindings.push({ specifier: node.moduleSpecifier.text, names });
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(source);
  return bindings;
}

describe('script import integrity', () => {
  it('resolves every relative import declared under scripts/', () => {
    const broken: string[] = [];

    for (const file of collectScriptFiles(SCRIPTS_DIR)) {
      const fileDir = path.dirname(file);
      for (const specifier of moduleSpecifiers(file)) {
        if (!specifier.startsWith('.')) continue;
        if (resolveModuleFile(path.resolve(fileDir, specifier)) !== null) continue;
        broken.push(`${relativeToRoot(file)} -> ${specifier}`);
      }
    }

    expect(broken).toEqual([]);
  });

  it('imports named bindings only from modules that export something', () => {
    const broken: string[] = [];

    for (const file of collectScriptFiles(SCRIPTS_DIR)) {
      for (const { specifier, names } of namedImportBindings(file)) {
        if (!specifier.startsWith('.')) continue;
        const target = resolveModuleFile(path.resolve(path.dirname(file), specifier));
        if (target === null) continue;
        // dist/ is generated CommonJS build output (gitignored); its export shape
        // reflects the compiler, not the module contract.
        if (relativeToRoot(target).startsWith('dist/')) continue;
        const body = fs.readFileSync(target, 'utf8');
        if (/\bexport\b/.test(body) || /\bmodule\.exports\b/.test(body) || /\bexports\./.test(body)) continue;
        broken.push(`${relativeToRoot(file)} imports ${names.join(', ')} from ${relativeToRoot(target)} (no exports)`);
      }
    }

    expect(broken).toEqual([]);
  });
});
