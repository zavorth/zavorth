import { readdirSync, statSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcRoot = path.join(repoRoot, 'src');

/**
 * Bus-canonical gate: the runtime event bus doctrine becomes law.
 *
 * Only the canonical surfaces may CONSTRUCT the composite runtime event bus.
 * Any other file doing `new CompositeAgentRunRuntimeEventBus(` fails the
 * check - competing buses are how events silently stop reaching everyone.
 */
const CONSTRUCTION_ALLOWLIST = new Set([
  'src/domain/execution/infrastructure/agent/CompositeAgentRunRuntimeEventBus.ts',
  'src/bootstrap/bootstrapFoundationComposition.ts',
  'src/bootstrap/surfaceRuntimeFactories.ts',
  'src/bootstrap/companionComposition.ts',
]);

const COMPOSITE_CONSTRUCTION = /new\s+CompositeAgentRunRuntimeEventBus\s*\(/;

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full);
    return full.endsWith('.ts') ? [full] : [];
  });
}

const violations = [];
for (const file of walk(srcRoot)) {
  const relative = path.relative(repoRoot, file).split(path.sep).join('/');
  const content = readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (COMPOSITE_CONSTRUCTION.test(line) && !CONSTRUCTION_ALLOWLIST.has(relative)) {
      violations.push(`${relative}:${index + 1}: composite bus constructed outside the canonical surfaces`);
    }
  });
}

if (violations.length > 0) {
  console.error(`Bus-canonical check FAILED: ${violations.length} violation(s).`);
  for (const violation of violations) console.error(`  ${violation}`);
  console.error('Only the canonical surfaces may construct the runtime event bus:');
  for (const allowed of CONSTRUCTION_ALLOWLIST) console.error(`  - ${allowed}`);
  process.exit(1);
}

console.log('Bus-canonical check passed: composite bus constructed only by the canonical surfaces.');
