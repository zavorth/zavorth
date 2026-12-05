import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve('packages/zavorth-ui/src/i18n/dictionaries');
const files = fs
  .readdirSync(dir)
  .filter((name) => name.endsWith('.ts') && name !== 'index.ts')
  .sort();

let totalDuplicates = 0;
for (const file of files) {
  const content = fs.readFileSync(path.join(dir, file), 'utf8');
  const seen = new Map<string, number>();
  for (const match of content.matchAll(/^\s*'([^']+)'\s*:/gm)) {
    const key = match[1];
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  const duplicates = [...seen.entries()].filter(([, count]) => count > 1);
  if (duplicates.length > 0) {
    totalDuplicates += duplicates.reduce((sum, [, count]) => sum + count - 1, 0);
    console.log(`${file.padEnd(12)} duplicate_keys=${duplicates.length} extra_blocks=${duplicates.reduce((sum, [, count]) => sum + count - 1, 0)}`);
    for (const [key, count] of duplicates.slice(0, 5)) console.log(`  ${key} x${count}`);
  }
}
console.log(`TOTAL extra_blocks=${totalDuplicates}`);
