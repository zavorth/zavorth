import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve('.');

function walk(dir) {
  let files = [];
  try {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if ([
          'node_modules',
          '.git',
          '.agents',
          'dist',
          'build',
          'coverage',
          '.turbo',
          '.next',
          'tests',
          '__tests__',
          'fixtures',
          'temp',
          'tmp',
          'brain'
        ].includes(ent.name)) continue;
        files = files.concat(walk(full));
      } else if (ent.isFile()) {
        if (/\.(ts|tsx|js|mjs|cjs)$/.test(ent.name) &&
            !ent.name.includes('.test.') &&
            !ent.name.includes('.spec.') &&
            !ent.name.includes('.mock.')) {
          files.push(full);
        }
      }
    }
  } catch (e) {}
  return files;
}

const allFiles = walk(path.join(repoRoot, 'src'));

function toPosix(p) {
  return path.relative(repoRoot, p).split(path.sep).join('/');
}

const relFiles = allFiles.map(toPosix);

const vendors = ['gemini', 'telegram', 'openai', 'discord', 'anthropic', 'claude'];

function isExcluded(filePath) {
  // Provider adapters
  if (filePath.startsWith('src/providers/')) return true;
  if (filePath.startsWith('src/adapters/')) return true;
  
  // Channel adapters
  if (filePath.startsWith('src/gateways/channels/')) return true;
  
  // Catalogs / manifests / data
  if (filePath.includes('/catalogs/') || filePath.includes('/catalog/')) return true;
  if (filePath.includes('/manifests/') || filePath.endsWith('.manifest.ts') || filePath.endsWith('.plugin.ts')) return true;
  if (filePath.includes('/locales/') || filePath.startsWith('src/i18n/')) return true;

  return false;
}

const summary = {};

for (const vendor of vendors) {
  const regexLiteral = new RegExp(`['"\`]${vendor}['"\`]`, 'gi');
  const regexWord = new RegExp(`\\b${vendor}\\b`, 'gi');

  const fileStats = [];

  for (const f of relFiles) {
    if (isExcluded(f)) continue;

    const content = fs.readFileSync(path.join(repoRoot, f), 'utf8');
    const literalMatches = content.match(regexLiteral);
    const wordMatches = content.match(regexWord);

    if (wordMatches && wordMatches.length > 0) {
      fileStats.push({
        file: f,
        literalCount: literalMatches ? literalMatches.length : 0,
        wordCount: wordMatches.length,
      });
    }
  }

  summary[vendor] = {
    filesWithWord: fileStats.length,
    totalWordCount: fileStats.reduce((acc, s) => acc + s.wordCount, 0),
    filesWithLiteral: fileStats.filter(s => s.literalCount > 0).length,
    totalLiteralCount: fileStats.reduce((acc, s) => acc + s.literalCount, 0),
    fileList: fileStats.sort((a, b) => b.wordCount - a.wordCount)
  };
}

fs.writeFileSync(
  path.join(repoRoot, '.agents', 'explorer_p0_2', 'census_summary.json'),
  JSON.stringify(summary, null, 2)
);

// Print compact table
console.log('--- COMPACT VENDOR CENSUS (OUTSIDE ADAPTERS & CATALOGS) ---');
for (const [v, data] of Object.entries(summary)) {
  console.log(`${v.padEnd(10)} | files(word): ${String(data.filesWithWord).padStart(4)} | words: ${String(data.totalWordCount).padStart(5)} | files(literal): ${String(data.filesWithLiteral).padStart(4)} | literals: ${String(data.totalLiteralCount).padStart(4)}`);
}
