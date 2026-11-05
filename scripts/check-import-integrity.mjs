/**
 * Import integrity gate.
 *
 * Verifies that every relative import and re-export specifier in the scanned
 * source trees resolves to a file that exists, and reports the exact caller
 * and line when it does not.
 *
 * Agnostic by construction: it knows nothing about providers, domains or
 * file names. It only resolves specifiers against the filesystem using the
 * extension order TypeScript itself uses, so a rename or a move anywhere in
 * the repository is caught in one pass instead of after a full typecheck.
 *
 * Scope: `src` and `devtools`, minus every directory the root `tsconfig.json`
 * excludes. `src/ai-gateway` in particular compiles with
 * `moduleResolution: bundler`, where a `.js` specifier is mapped to its `.ts`
 * sibling by the resolver rather than by a file on disk, so probing the
 * filesystem there reports false positives. Package specifiers
 * (`openai`, `@zavorth/...`) are likewise skipped: they resolve through
 * node_modules or tsconfig paths, which is a different concern.
 */
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = process.argv[2] ?? process.cwd();
const SCAN_ROOTS = ['src', 'devtools'];
const SOURCE_EXT = /\.(ts|tsx|mts|cts)$/;

/** Directories the root tsconfig excludes — never scanned. */
const EXCLUDED_PREFIXES = [
  'src/ai-gateway',
  'src/domain/surface/presentation/web-app',
  'src/presentation/zavorth-control',
  'src/zavorth-control',
];

function isExcluded(rel) {
  return EXCLUDED_PREFIXES.some((prefix) => rel === prefix || rel.startsWith(`${prefix}/`));
}

/** Extension candidates TypeScript tries, in order, for a relative specifier. */
const RESOLVE_ORDER = ['.ts', '.tsx', '.d.ts', '.js', '.jsx', '.mjs', '.cjs'];

function listSourceFiles(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.next') continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const rel = path.relative(repoRoot, abs).split(path.sep).join('/');
      if (isExcluded(rel)) continue;
      listSourceFiles(abs, out);
    } else if (SOURCE_EXT.test(entry.name)) {
      const rel = path.relative(repoRoot, abs).split(path.sep).join('/');
      if (isExcluded(rel)) continue;
      out.push(abs);
    }
  }
  return out;
}

/** True when the specifier resolves to a real file under the repository. */
function resolves(absSpecifier, fromFile) {
  const base = path.resolve(path.dirname(fromFile), absSpecifier);

  // A `.js`/`.mjs`/`.cjs` specifier denotes the compiled form; TypeScript
  // resolves it to the sibling `.ts`, `.tsx` or `.d.ts` source. Probe that
  // mapping first, because appending an extension to `.js` would be wrong.
  const COMPILED_TO_SOURCE = { '.js': ['.ts', '.tsx', '.d.ts'], '.mjs': ['.mts'], '.cjs': ['.cts'] };
  for (const [compiled, sources] of Object.entries(COMPILED_TO_SOURCE)) {
    if (base.endsWith(compiled)) {
      const stem = base.slice(0, -compiled.length);
      for (const source of sources) {
        if (fs.existsSync(`${stem}${source}`)) return true;
      }
    }
  }

  // Exact file, for specifiers that already carry their real extension.
  if (fs.existsSync(base) && fs.statSync(base).isFile()) return true;

  // Extension probing, mirroring TypeScript's order.
  for (const ext of RESOLVE_ORDER) {
    const candidate = `${base}${ext}`;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return true;
  }

  // Directory import: index or package main.
  if (fs.existsSync(base) && fs.statSync(base).isDirectory()) {
    for (const ext of RESOLVE_ORDER) {
      const idx = path.join(base, `index${ext}`);
      if (fs.existsSync(idx)) return true;
    }
    const pkg = path.join(base, 'package.json');
    if (fs.existsSync(pkg)) {
      try {
        const main = JSON.parse(fs.readFileSync(pkg, 'utf8')).main;
        if (main && fs.existsSync(path.resolve(base, main))) return true;
      } catch {
        // Malformed package.json is not this gate's concern.
      }
    }
  }
  return false;
}

const MODULE_SPECIFIER =
  /(?:^|[^\w$.])(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\sfrom\s+)?['"](\.[^'"]*)['"]/g;
const DYNAMIC_IMPORT = /\bimport\s*\(\s*['"](\.[^'"]*)['"]\s*\)/g;

/**
 * Strips comments so commented-out example code is never reported. A naive
 * regex leaves `// await import('./gone.js')` looking live, which produced
 * three false positives on its first run.
 */
function stripComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const two = src.slice(i, i + 2);
    if (two === '/*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? n : end + 2;
      out += ' ';
      continue;
    }
    if (two === '//') {
      const end = src.indexOf('\n', i + 2);
      i = end === -1 ? n : end;
      continue;
    }
    const ch = src[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      const close = src.indexOf(ch, i + 1);
      const stop = close === -1 ? n : close;
      out += src.slice(i, stop + 1);
      i = stop + 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

const files = [];
for (const scope of SCAN_ROOTS) {
  listSourceFiles(path.join(repoRoot, scope), files);
}

const broken = [];
let checked = 0;

for (const file of files) {
  let src;
  try {
    src = fs.readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
  const code = stripComments(src);

  const specs = new Map();
  const collect = (re) => {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(code)) !== null) {
      const before = code.slice(0, m.index);
      const line = before.split('\n').length;
      if (!specs.has(m[1])) specs.set(m[1], line);
    }
  };
  collect(MODULE_SPECIFIER);
  collect(DYNAMIC_IMPORT);

  for (const [spec, line] of specs) {
    checked += 1;
    if (!resolves(spec, file)) {
      broken.push({ file: path.relative(repoRoot, file).split(path.sep).join('/'), line, spec });
    }
  }
}

const rel = (f) => f.split(path.sep).join('/');

console.log(`scanned files: ${files.length}`);
console.log(`checked specifiers: ${checked}`);
console.log(`broken: ${broken.length}`);
for (const b of broken) {
  console.log(`  ${rel(b.file)}:${b.line}  ->  ${b.spec}`);
}

if (broken.length > 0) {
  console.error(
    `\nFAIL: ${broken.length} relative import(s) do not resolve. Rename the target or repoint the caller.`
  );
  process.exitCode = 1;
}
