import fs from 'node:fs';
import path from 'node:path';

const data = JSON.parse(fs.readFileSync('.agents/explorer_p0_2/census_summary.json', 'utf8'));

for (const [vendor, info] of Object.entries(data)) {
  console.log(`\n=== Breakdown for ${vendor.toUpperCase()} ===`);
  const dirCounts = {};
  for (const item of info.fileList) {
    const parts = item.file.split('/');
    const top = parts.slice(0, 2).join('/');
    if (!dirCounts[top]) dirCounts[top] = { files: 0, words: 0, literals: 0 };
    dirCounts[top].files++;
    dirCounts[top].words += item.wordCount;
    dirCounts[top].literals += item.literalCount;
  }
  for (const [dir, cnt] of Object.entries(dirCounts).sort((a, b) => b.files - a.files)) {
    console.log(`  ${dir.padEnd(20)}: ${String(cnt.files).padStart(3)} files | ${String(cnt.words).padStart(4)} words | ${String(cnt.literals).padStart(4)} literals`);
  }
}
