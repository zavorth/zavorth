import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve('.');
const config = JSON.parse(fs.readFileSync(path.join(repoRoot, 'config', 'agnostic-ratchet.json'), 'utf8'));

function walk(dir) {
  let files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const ent of entries) {
    if (config.ignoredPaths.includes(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      files = files.concat(walk(full));
    } else if (/\.(ts|tsx|js|mjs|cjs)$/.test(ent.name) &&
               !ent.name.includes('.test.') &&
               !ent.name.includes('.spec.') &&
               !ent.name.includes('.mock.')) {
      files.push(full);
    }
  }
  return files;
}

const allFiles = walk(path.join(repoRoot, 'src'));
console.log(`Total non-test source files in src: ${allFiles.length}`);

const vendors = Object.keys(config.ceilings);
const independentCounts = {};
for (const v of vendors) independentCounts[v] = 0;

for (const file of allFiles) {
  const rel = file.replace(/\\/g, '/');
  const isAdapter = config.adapterBoundaries.some(b => rel.includes(b));
  const isCatalog = config.catalogDataPatterns.some(p => rel.includes(p));
  if (isAdapter || isCatalog) continue;

  const content = fs.readFileSync(file, 'utf8');
  for (const v of vendors) {
    const re = new RegExp(`['"\`]${v}['"\`]`, 'gi');
    if (re.test(content)) {
      independentCounts[v]++;
    }
  }
}

console.log('Independent Census Counts:', JSON.stringify(independentCounts, null, 2));
console.log('Configured Ceilings:      ', JSON.stringify(config.ceilings, null, 2));

let matched = true;
for (const v of vendors) {
  if (independentCounts[v] !== config.ceilings[v]) {
    console.error(`MISMATCH on ${v}: independent=${independentCounts[v]} vs config=${config.ceilings[v]}`);
    matched = false;
  }
}

if (matched) {
  console.log('AUDIT VERIFICATION SUCCESS: All independent census counts EXACTLY match configured ceilings.');
} else {
  console.error('AUDIT VERIFICATION FAILURE: Census mismatch detected.');
  process.exit(1);
}
