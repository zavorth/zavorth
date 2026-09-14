import fs from 'node:fs';
import path from 'node:path';

const data = JSON.parse(fs.readFileSync('.agents/explorer_p0_2/census_summary.json', 'utf8'));

console.log('=== SCOPE 2: CORE REPOSITORY (Excluding src/services and src/ai-gateway) ===');
for (const [vendor, info] of Object.entries(data)) {
  const filtered = info.fileList.filter(f => !f.file.startsWith('src/services/') && !f.file.startsWith('src/ai-gateway/'));
  const filesWithWord = filtered.length;
  const totalWords = filtered.reduce((a, b) => a + b.wordCount, 0);
  const filesWithLit = filtered.filter(f => f.literalCount > 0).length;
  const totalLits = filtered.reduce((a, b) => a + b.literalCount, 0);
  console.log(`${vendor.padEnd(10)} | files(word): ${String(filesWithWord).padStart(3)} | words: ${String(totalWords).padStart(4)} | files(lit): ${String(filesWithLit).padStart(3)} | literals: ${String(totalLits).padStart(4)}`);
}
