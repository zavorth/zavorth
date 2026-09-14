import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve('.');
const configPath = path.join(repoRoot, 'config', 'agnostic-ratchet.json');
const originalConfig = fs.readFileSync(configPath, 'utf8');

try {
  // Adversarial injection: lower the ceiling of claude to 44 (actual is 45)
  const modified = JSON.parse(originalConfig);
  modified.ceilings.claude = 44;
  fs.writeFileSync(configPath, JSON.stringify(modified, null, 2), 'utf8');

  let failedAsExpected = false;
  let stdout = '';
  let stderr = '';

  try {
    execSync('node scripts/agnostic-ratchet.mjs', { cwd: repoRoot, stdio: 'pipe' });
  } catch (err) {
    failedAsExpected = (err.status === 1);
    stdout = err.stdout?.toString() || '';
    stderr = err.stderr?.toString() || '';
  }

  if (!failedAsExpected) {
    console.error('ADVERSARIAL TEST FAILED: Ratchet did NOT fail when ceiling was exceeded!');
    process.exit(1);
  }

  if (!stderr.includes("[agnostic-ratchet] CI FAILURE: Vendor occurrence ceiling exceeded!")) {
    console.error('ADVERSARIAL TEST FAILED: Ratchet did NOT report expected error message!');
    process.exit(1);
  }

  if (!stderr.includes("Vendor 'claude' exceeded ceiling: current 45 > allowed 44 (+1)")) {
    console.error('ADVERSARIAL TEST FAILED: Ratchet did NOT report exact overflow math!');
    process.exit(1);
  }

  console.log('ADVERSARIAL STRESS TEST PASSED: Ratchet strictly enforced ceiling, exited with code 1, and printed exact violation report.');
} finally {
  // Restore original config
  fs.writeFileSync(configPath, originalConfig, 'utf8');
}
