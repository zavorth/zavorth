import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve('.');

function walk(dir) {
  let files = [];
  try {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (['node_modules', '.git', '.agents', 'dist', 'build', 'coverage', '.turbo', '.next'].includes(ent.name)) continue;
        files = files.concat(walk(full));
      } else if (ent.isFile()) {
        if (/\.(ts|tsx|js|mjs|cjs)$/.test(ent.name) && !ent.name.includes('.test.') && !ent.name.includes('.spec.')) {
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

console.log(`Total non-test ts/tsx/js files in src: ${relFiles.length}`);

// Test condition for gemini:
// Exclude src/providers/**, src/adapters/**
const geminiNonAdapter = relFiles.filter(f => {
  if (f.startsWith('src/providers/')) return false;
  if (f.startsWith('src/adapters/')) return false;
  return true;
});

console.log('--- GEMINI ---');
console.log('Non-adapter files count:', geminiNonAdapter.length);
const geminiLiterals = geminiNonAdapter.filter(f => {
  const c = fs.readFileSync(path.join(repoRoot, f), 'utf8');
  return /['"`]gemini['"`]/i.test(c);
});
console.log('Files with literal "gemini":', geminiLiterals.length);

const geminiWord = geminiNonAdapter.filter(f => {
  const c = fs.readFileSync(path.join(repoRoot, f), 'utf8');
  return /\bgemini\b/i.test(c);
});
console.log('Files with word \\bgemini\\b:', geminiWord.length);

// What if we also exclude src/services (or demo services) or src/ai-gateway?
const geminiExclAiGw = geminiLiterals.filter(f => !f.startsWith('src/ai-gateway/'));
console.log('geminiLiterals excluding src/ai-gateway/:', geminiExclAiGw.length);

const geminiExclServices = geminiLiterals.filter(f => !f.startsWith('src/services/'));
console.log('geminiLiterals excluding src/services/:', geminiExclServices.length);

const geminiExclBoth = geminiLiterals.filter(f => !f.startsWith('src/services/') && !f.startsWith('src/ai-gateway/'));
console.log('geminiLiterals excluding services and ai-gateway:', geminiExclBoth.length);
console.log('Files in geminiExclBoth:', geminiExclBoth);

console.log('\n--- TELEGRAM ---');
const telegramNonAdapter = relFiles.filter(f => {
  if (f.startsWith('src/gateways/channels/telegram/')) return false;
  if (f.startsWith('src/adapters/channels/')) return false;
  return true;
});
console.log('Non-adapter telegram files count:', telegramNonAdapter.length);
const telegramLiterals = telegramNonAdapter.filter(f => {
  const c = fs.readFileSync(path.join(repoRoot, f), 'utf8');
  return /['"`]telegram['"`]/i.test(c);
});
console.log('Files with literal "telegram":', telegramLiterals.length);

const telegramExclBoth = telegramLiterals.filter(f => !f.startsWith('src/services/') && !f.startsWith('src/ai-gateway/'));
console.log('telegramLiterals excluding services and ai-gateway:', telegramExclBoth.length);

