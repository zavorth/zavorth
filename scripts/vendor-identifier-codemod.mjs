/**
 * Vendor-identifier codemod.
 *
 * Replaces the hardcoded vendor tokens (`'gemini'`, `'telegram'`, ...) that
 * live outside the adapter boundaries with a reference to the canonical
 * catalog module that owns them.
 *
 * The rewrite is AST-driven, not textual: the position of the literal decides
 * the replacement. A literal in an expression position becomes the constant
 * (`CHANNEL_IDS.telegram`); a literal in a type position becomes its type
 * (`typeof CHANNEL_IDS.telegram`); a literal used as an object key becomes a
 * computed key (`[CHANNEL_IDS.telegram]:`).
 *
 * Usage:
 *   node scripts/vendor-identifier-codemod.mjs            # apply
 *   node scripts/vendor-identifier-codemod.mjs --dry-run  # report only
 *   node scripts/vendor-identifier-codemod.mjs --only <substring>
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dryRun = process.argv.includes('--dry-run');
const onlyArg = process.argv.indexOf('--only');
const only = onlyArg >= 0 ? process.argv[onlyArg + 1] : null;

const CHANNEL_CATALOG = 'src/domain/channels/catalog/ChannelIdentifiers.ts';
const PROVIDER_CATALOG = 'src/domain/providers/catalog/ProviderIdentifiers.ts';

const CHANNEL_TOKENS = new Set(['telegram', 'discord']);
const PROVIDER_TOKENS = new Set(['gemini', 'openai', 'anthropic', 'claude']);

/** How a token reaches a file: which catalog owns it and under which name. */
function tokenBinding(token) {
  if (CHANNEL_TOKENS.has(token)) {
    return { catalog: CHANNEL_CATALOG, constant: 'CHANNEL_IDS', member: token };
  }
  if (PROVIDER_TOKENS.has(token)) {
    return { catalog: PROVIDER_CATALOG, constant: 'PROVIDER_IDS', member: token };
  }
  return null;
}

/** The relative specifier a file uses to reach a catalog module. */
function relativeSpecifier(fromFile, toFile) {
  const relative = path.relative(path.dirname(fromFile), toFile).split(path.sep).join('/');
  const withoutExtension = relative.replace(/\.ts$/, '');
  return withoutExtension.startsWith('.') ? `${withoutExtension}.js` : `./${withoutExtension}.js`;
}

function listVersionedSources() {
  const listed = execFileSync('git', ['ls-files', '--cached', '-z', '--', 'src'], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  return listed
    .split('\0')
    .filter(Boolean)
    .filter((rel) => /\.(ts|tsx)$/.test(rel) && !/\.(test|spec|mock)\./.test(rel));
}

const IGNORED_PREFIXES = [
  'src/domain/providers/',
  'src/domain/channels/',
  'src/providers/',
  'src/adapters/',
  'src/gateways/channels/',
  'src/ai-gateway/',
  'src/shared/config/',
  // Translations are prose: a vendor name inside a translated sentence is a
  // word, not an identifier, and the catalog already exempts this tree.
  'src/i18n/',
];

/** True when the file already sits inside a place where vendor names belong. */
function isInsideBoundary(rel) {
  return IGNORED_PREFIXES.some((prefix) => rel.startsWith(prefix));
}

/**
 * Decides whether the literal is used as a type or as a value.
 *
 * A literal is a type when one of its ancestors is a type node and no
 * expression node sits between them.
 */
function isTypePosition(node) {
  let current = node.parent;
  while (current) {
    if (ts.isTypeNode(current)) return true;
    if (
      ts.isExpression(current) ||
      ts.isStatement(current) ||
      ts.isSourceFile(current) ||
      ts.isModuleBlock(current)
    ) {
      return false;
    }
    current = current.parent;
  }
  return false;
}

/** The replacement text for one literal occurrence. */
function replacementFor(node, binding) {
  const parent = node.parent;

  /**
   * A literal under `as const` keeps its literal type through the
   * assertion, and the catalog constant already carries that same literal
   * type. Replacing the whole assertion with the constant keeps the type
   * and drops the now-meaningless `as const` — which the language forbids
   * on anything but a literal expression.
   */
  if (parent && ts.isAsExpression(parent) && parent.expression === node && isConstAssertion(parent.type)) {
    return { text: `${binding.constant}.${binding.member}`, needsTypeof: false, expandTo: parent };
  }

  if (isTypePosition(node)) {
    // A property name in a type literal has to become a computed name.
    if (parent && ts.isPropertySignature(parent) && parent.name === node) {
      return { text: `[typeof ${binding.constant}.${binding.member}]`, needsTypeof: true };
    }
    if (parent && ts.isMethodSignature(parent) && parent.name === node) {
      return { text: `[typeof ${binding.constant}.${binding.member}]`, needsTypeof: true };
    }
    return { text: `typeof ${binding.constant}.${binding.member}`, needsTypeof: true };
  }

  // An object key in a value position has to become a computed name.
  if (parent && ts.isPropertyAssignment(parent) && parent.name === node) {
    return { text: `[${binding.constant}.${binding.member}]`, needsTypeof: false };
  }
  if (parent && ts.isShorthandPropertyAssignment(parent)) {
    return { text: binding.constant, needsTypeof: false };
  }

  return { text: `${binding.constant}.${binding.member}`, needsTypeof: false };
}

/** True when a type node is the `const` assertion. */
function isConstAssertion(typeNode) {
  return (
    ts.isTypeReferenceNode(typeNode) &&
    typeNode.typeName.getText() === 'const' &&
    typeNode.typeArguments === undefined
  );
}

/** Collects the literal occurrences of every tracked token in one file. */
function collectOccurrences(sourceFile) {
  const found = [];

  const visit = (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const binding = tokenBinding(node.text);
      if (binding) {
        found.push({ node, binding });
      }
      // A literal nested in another literal is prose, not an identifier.
      return;
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return found;
}

/**
 * Finds vendor tokens that only appear inside a longer string.
 *
 * Those are descriptions and messages rather than identifiers, and rewriting
 * them as an expression would corrupt the text. They are reported so a human
 * can decide whether the copy should mention the vendor at all.
 */
function findProseOccurrences(text, occurrences) {
  const covered = new Set();
  for (const { node } of occurrences) {
    for (let pos = node.getStart(); pos < node.getEnd(); pos += 1) covered.add(pos);
  }

  const prose = [];
  const pattern = /['"`](gemini|openai|anthropic|claude|telegram|discord)['"`]/g;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    let inside = false;
    for (let pos = start; pos < end; pos += 1) {
      if (covered.has(pos)) inside = true;
    }
    if (inside) continue;
    const line = text.slice(0, start).split(/\r?\n/).length;
    prose.push({ line, token: match[1], snippet: match[0] });
  }
  return prose;
}

/**
 * Finds where a catalog import belongs in a file that has no import yet.
 *
 * A file that starts with a module doc comment keeps that comment on top —
 * it documents the module, not the import — and the import goes right below
 * it. A file without a doc comment gets the import at the top, followed by a
 * blank line, so it never ends up glued to the first statement.
 */
function findHeaderAnchor(text) {
  const leading = text.search(/\S/);
  if (leading < 0) return { offset: 0, prefix: '', suffix: '\n\n' };

  if (text.startsWith('/**', leading)) {
    const commentEnd = text.indexOf('*/', leading);
    if (commentEnd >= 0) {
      return { offset: commentEnd + 2, prefix: '\n\n', suffix: '\n\n' };
    }
  }

  return { offset: leading, prefix: '', suffix: '\n\n' };
}

/** Inserts or merges the catalog import. */
function applyImport(sourceFile, text, edits, needed) {
  if (needed.size === 0) return text;

  const byCatalog = new Map();
  for (const binding of needed.values()) {
    if (!byCatalog.has(binding.catalog)) byCatalog.set(binding.catalog, new Set());
    byCatalog.get(binding.catalog).add(binding.constant);
  }

  const importLines = [];
  const existing = new Map();
  sourceFile.statements.forEach((statement) => {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) return;
    const specifier = statement.moduleSpecifier.text;
    const clause = statement.importClause;
    if (!clause || !clause.namedBindings || !ts.isNamedImports(clause.namedBindings)) return;
    const names = clause.namedBindings.elements.map((element) => element.name.text);
    existing.set(specifier, { statement, names, specifier });
  });

  const mergeEdits = [];
  for (const [catalog, constants] of byCatalog) {
    const specifier = relativeSpecifier(sourceFile.fileName, catalog);
    const hit = existing.get(specifier);
    if (hit) {
      const missing = [...constants].filter((name) => !hit.names.includes(name)).sort();
      if (missing.length > 0) {
        mergeEdits.push({
          start: hit.statement.getEnd(),
          end: hit.statement.getEnd(),
          text: `\nimport { ${missing.join(', ')} } from '${specifier}';`,
        });
      }
    } else {
      importLines.push(`import { ${[...constants].sort().join(', ')} } from '${specifier}';`);
    }
  }

  /**
   * Every edit is measured against the original text, so they must all be
   * applied in one pass. Applying them in sequence would feed the second
   * pass the already-rewritten text while its offsets still pointed at the
   * original one, and every replacement that changed the file length would
   * shift the import into the middle of an unrelated statement.
   */
  const allEdits = [...edits, ...mergeEdits];

  if (importLines.length > 0) {
    // Place the import after the last top-level import, so it does not split
    // the file header from its own import block.
    let anchor = 0;
    let hasImport = false;
    for (const statement of sourceFile.statements) {
      if (ts.isImportDeclaration(statement)) {
        hasImport = true;
        anchor = Math.max(anchor, statement.getEnd());
      }
    }

    if (hasImport) {
      allEdits.push({
        start: anchor,
        end: anchor,
        text: `\n${importLines.join('\n')}`,
      });
    } else {
      const header = findHeaderAnchor(text);
      allEdits.push({
        start: header.offset,
        end: header.offset,
        text: `${header.prefix}${importLines.join('\n')}${header.suffix}`,
      });
    }
  }

  return applyEdits(text, allEdits);
}

/**
 * Applies non-overlapping edits to a text.
 *
 * The edits are sorted by descending start offset, so an edit never shifts
 * the offsets of the edits still waiting to be applied. Insertions that share
 * a start offset are applied in reverse declaration order, which makes the
 * last declared insertion end up last in the resulting text.
 */
function applyEdits(text, edits) {
  const sorted = edits
    .map((edit, index) => ({ edit, index }))
    .sort((a, b) => b.edit.start - a.edit.start || b.index - a.index);

  let result = text;
  for (const { edit } of sorted) {
    result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  }
  return result;
}

/**
 * Parses a rewritten file and reports the syntax errors it introduced.
 *
 * The rewrite is mechanical, so a parse failure means the codemod — not the
 * source — is wrong. The report is the guard that keeps a mechanical pass
 * from silently corrupting the tree.
 */
function findSyntaxErrors(rel, text) {
  const parsed = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const diagnostics = parsed.parseDiagnostics ?? [];
  return diagnostics.map((diagnostic) => {
    const start = diagnostic.start ?? 0;
    const { line, character } = parsed.getLineAndCharacterOfPosition(start);
    return {
      line: line + 1,
      column: character + 1,
      message: ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '),
    };
  });
}

function processFile(rel) {
  const abs = path.join(repoRoot, rel);
  if (!fs.existsSync(abs)) return null;
  const text = fs.readFileSync(abs, 'utf8');
  const sourceFile = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

  const occurrences = collectOccurrences(sourceFile);
  if (occurrences.length === 0) return null;

  const prose = findProseOccurrences(text, occurrences);
  const edits = [];
  const needed = new Map();

  for (const { node, binding } of occurrences) {
    const replacement = replacementFor(node, binding);
    const target = replacement.expandTo ?? node;
    edits.push({
      start: target.getStart(sourceFile),
      end: target.getEnd(),
      text: replacement.text,
    });
    needed.set(`${binding.catalog}:${binding.constant}`, binding);
  }

  const updated = applyImport(sourceFile, text, edits, needed);
  return { rel, occurrences, prose, updated, syntaxErrors: findSyntaxErrors(rel, updated) };
}

let files = listVersionedSources().filter((rel) => !isInsideBoundary(rel));

if (only) {
  files = files.filter((rel) => rel === only || rel.includes(only));
  if (files.length === 0) {
    console.error(`[vendor-identifier-codemod] no file matched "${only}"`);
    process.exit(2);
  }
}

let changedFiles = 0;
let changedOccurrences = 0;
const proseReport = [];
const touched = [];
const broken = [];

for (const rel of files) {
  const result = processFile(rel);
  if (!result) continue;
  if (result.occurrences.length > 0) {
    changedFiles += 1;
    changedOccurrences += result.occurrences.length;
    touched.push(rel);
    if (result.prose.length > 0) {
      proseReport.push({ rel, prose: result.prose });
    }
    if (result.syntaxErrors.length > 0) {
      // A file that no longer parses is never written: the tree must stay
      // compilable even when the codemod itself is at fault.
      broken.push({ rel, syntaxErrors: result.syntaxErrors });
    } else if (!dryRun) {
      fs.writeFileSync(path.join(repoRoot, rel), result.updated, 'utf8');
    }
  }
}

console.log(`[vendor-identifier-codemod] ${dryRun ? 'DRY RUN' : 'APPLIED'}`);
console.log(`  files touched     : ${changedFiles}`);
console.log(`  literals replaced : ${changedOccurrences}`);

if (broken.length > 0) {
  console.error(`\n  SYNTAX ERRORS introduced by the rewrite: ${broken.length} file(s)`);
  for (const entry of broken) {
    console.error(`   ${entry.rel}`);
    for (const error of entry.syntaxErrors) {
      console.error(`     line ${error.line}, column ${error.column}: ${error.message}`);
    }
  }
  process.exit(1);
}

if (proseReport.length > 0) {
  console.log(`\n  vendor names inside longer strings (need a human decision): ${proseReport.length} file(s)`);
  for (const entry of proseReport) {
    console.log(`   ${entry.rel}`);
    for (const item of entry.prose) {
      console.log(`     line ${item.line}: ${item.snippet}`);
    }
  }
}

fs.writeFileSync(
  path.join(process.env.TEMP || '/tmp', 'vendor-codemod-touched.txt'),
  touched.join('\n'),
  'utf8',
);
