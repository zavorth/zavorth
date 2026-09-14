import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve('.');
const srcRoot = path.join(repoRoot, 'src');

function walk(dir) {
  let files = [];
  try {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (['node_modules', '.git', '.agents', 'dist', 'build', 'coverage', '.turbo', '.next'].includes(ent.name)) continue;
        files = files.concat(walk(full));
      } else if (ent.isFile()) {
        if (/\.(ts|tsx|js|mjs|cjs)$/.test(ent.name)) {
          files.push(full);
        }
      }
    }
  } catch (e) {}
  return files;
}

const allFiles = walk(srcRoot);
console.log(`Total ts/tsx/js files in src: ${allFiles.length}`);

// Let's test various candidate adapter exclusions:
// Exclusion 1: src/providers/** and src/gateways/channels/<vendor>/**
// Exclusion 2: also src/adapters/**
// Exclusion 3: also data / catalogs / manifests / locales

const vendors = ['gemini', 'telegram', 'openai', 'discord'];

function toPosix(p) {
  return path.relative(repoRoot, p).split(path.sep).join('/');
}

for (const vendor of vendors) {
  console.log(`\n=================== VENDOR: ${vendor} ===================`);
  const regexLiteral = new RegExp(`['"\`]${vendor}['"\`]`, 'i');
  const regexWord = new RegExp(`\\b${vendor}\\b`, 'i');

  const filesWithWord = allFiles.map(toPosix).filter(f => {
    const content = fs.readFileSync(path.join(repoRoot, f), 'utf8');
    return regexWord.test(content);
  });

  const filesWithLiteral = allFiles.map(toPosix).filter(f => {
    const content = fs.readFileSync(path.join(repoRoot, f), 'utf8');
    return regexLiteral.test(content);
  });

  console.log(`Files with word boundary \\b${vendor}\\b: ${filesWithWord.length}`);
  console.log(`Files with literal quote '${vendor}': ${filesWithLiteral.length}`);

  // Breakdown by top-level src directory for literal
  const breakdown = {};
  for (const f of filesWithLiteral) {
    const parts = f.split('/');
    const top = parts.slice(0, 2).join('/'); // e.g. src/services, src/agents
    breakdown[top] = (breakdown[top] || 0) + 1;
  }
  console.log('Breakdown by top directory for literal:');
  for (const [k, v] of Object.entries(breakdown).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k}: ${v}`);
  }
}
