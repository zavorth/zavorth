/**
 * Scans the source tree for relative imports whose target does not resolve.
 * Resolution mirrors the repo convention: a `.js` specifier maps to a
 * sibling `.ts`/`.tsx`, or to a directory `index.ts`.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2] ? path.resolve(process.argv[2]) : 'C:/DEV WORKSPACE/Projetos/Zavorth';
const srcRoot = path.join(root, 'src');

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
      continue;
    }
    if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

const files = walk(srcRoot, []);
const IMPORT_RE = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)['"](\.[^'"]+)['"]/g;
const broken = [];

for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  let match;
  IMPORT_RE.lastIndex = 0;
  while ((match = IMPORT_RE.exec(text)) !== null) {
    const spec = match[1];
    const resolvedDir = path.dirname(file);
    const base = path.resolve(resolvedDir, spec);
    const stem = base.replace(/\.(js|mjs|cjs|mts|cts)$/, '');
    const candidates = [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      `${stem}.ts`,
      `${stem}.tsx`,
      `${stem}.mts`,
      `${stem}.cts`,
      `${stem}/index.ts`,
      `${stem}/index.tsx`,
    ];
    const ok = candidates.some((candidate) => {
      try {
        return fs.statSync(candidate).isFile();
      } catch {
        return false;
      }
    });
    if (!ok) {
      broken.push(`${path.relative(root, file)} :: ${spec}`);
    }
  }
}

console.log('FILES_SCANNED', files.length);
console.log('BROKEN_RELATIVE_IMPORTS', broken.length);
for (const entry of broken) {
  console.log('  ', entry);
}

// --gate turns the scan into a check: non-zero exit when any relative import
// fails to resolve, so a relocation can never rot silently again.
if (process.argv.includes('--gate') && broken.length > 0) {
  process.exitCode = 1;
}
