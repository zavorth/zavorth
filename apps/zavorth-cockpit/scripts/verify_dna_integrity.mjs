import fs from 'fs';
import path from 'path';

const cockpitRoot = path.resolve('C:/DEV WORKSPACE/Projetos/Zavorth/apps/zavorth-cockpit');

const forbiddenPatterns = [
  { name: 'openclaw (case-insensitive)', regex: /openclaw/i },
  { name: 'lobster (case-insensitive)', regex: /lobster/i },
  { name: 'claw prefix/token', regex: /\bclaw\b|claw-|--oc-/i },
];

const ignoredDirs = new Set(['node_modules', 'dist', '.git']);

let totalFilesChecked = 0;
const violations = [];

function scanDirectory(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (ignoredDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanDirectory(full);
    } else if (entry.isFile()) {
      if (entry.name === 'verify_dna_integrity.mjs') continue;
      totalFilesChecked++;
      const relative = path.relative(cockpitRoot, full);
      
      // Check file name
      for (const pattern of forbiddenPatterns) {
        if (pattern.regex.test(entry.name)) {
          violations.push({
            file: relative,
            reason: `File name contains forbidden pattern: ${pattern.name}`,
          });
        }
      }

      // Check file content (only text files)
      if (/\.(css|ts|tsx|js|mjs|json|html|svg|md)$/i.test(entry.name)) {
        const content = fs.readFileSync(full, 'utf8');
        for (const pattern of forbiddenPatterns) {
          const match = content.match(pattern.regex);
          if (match) {
            violations.push({
              file: relative,
              reason: `File content contains forbidden pattern: ${pattern.name} (match: "${match[0]}")`,
            });
            break;
          }
        }
      }
    }
  }
}

console.log('====================================================');
console.log('   ZAVORTH COCKPIT: DNA PARAPHRASE INTEGRITY GATE  ');
console.log('====================================================');
console.log(`Target: ${cockpitRoot}`);

scanDirectory(cockpitRoot);

console.log(`\nTotal files analyzed: ${totalFilesChecked}`);

if (violations.length === 0) {
  console.log('\n[PASS] ZERO DNA LEAKAGE DETECTED.');
  console.log('All files, classes, styles, and assets comply with 100% Zavorth domain paraphrase.');
  process.exit(0);
} else {
  console.error(`\n[FAIL] Found ${violations.length} DNA leakage violation(s):`);
  for (const v of violations) {
    console.error(`  - ${v.file}: ${v.reason}`);
  }
  process.exit(1);
}
