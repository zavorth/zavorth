import { execSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';

const repoRoot = path.resolve('c:/DEV WORKSPACE/Projetos/Zavorth');

const batches = [
  {
    id: 1,
    name: 'Root Configurations, Plans and Metadata',
    message: 'chore(repo): update dependencies, root configurations, documentation and core plans',
    match: (f) => [
      'package.json',
      '.gitignore',
      'zavorth.json',
      'jest.phase3.config.cjs',
      'CHANGELOG.md',
      'PROJECT.md',
      'SECURITY.md',
      'ORIGINAL_REQUEST.md',
      'implementation_plan.md',
      'docs/PHASE_ERROR_LEDGER.md',
      'docs/browser-runtime.md',
      'docs/collaboration-ops-capabilities.md',
      'docs/config-governance.md'
    ].includes(f)
  },
  {
    id: 2,
    name: 'Model & Public REST Contracts',
    message: 'feat(contracts): add and update model runtime, public REST and session lifecycle contracts',
    match: (f) => f.startsWith('src/contracts/')
  },
  {
    id: 3,
    name: 'Policy, Security & Governance',
    message: 'feat(governance): enhance policy kernel, security breakers, isolation planes and audit ledgers',
    match: (f) => [
      'config/policy-bundle.v1.json',
      'config/security-operational-preset.json'
    ].includes(f) ||
      f.startsWith('src/cognitive-firewall/') ||
      f.startsWith('src/isolation/') ||
      f.startsWith('src/observability/') ||
      f.startsWith('src/policy/') ||
      f.startsWith('src/security/')
  },
  {
    id: 4,
    name: 'Configuration & Settings Registry',
    message: 'refactor(config): implement settings registry, sensitivity gates and config audit ledgers',
    match: (f) => f === 'config/mcp-tool-policy.json' || f.startsWith('src/config/')
  },
  {
    id: 5,
    name: 'Domain Core, Autonomy, Memory & Skills',
    message: 'feat(domain): add speculative reflection, causal memory graph ports and domain infrastructure',
    match: (f) =>
      f.startsWith('src/domain/execution/') ||
      f.startsWith('src/domain/external-agents/') ||
      f.startsWith('src/domain/memory/') ||
      f.startsWith('src/domain/nodes/') ||
      f.startsWith('src/domain/platform-ecosystem/') ||
      f.startsWith('src/domain/providers/') ||
      f.startsWith('src/domain/skills/') ||
      f.startsWith('src/autonomy/') ||
      f.startsWith('src/composition/') ||
      f.startsWith('src/infrastructure/autonomy/') ||
      f.startsWith('src/infrastructure/capability/') ||
      f.startsWith('src/infrastructure/memory/') ||
      f.startsWith('src/infrastructure/skills/') ||
      f.startsWith('src/infrastructure/external-agents/') ||
      f.startsWith('src/memory/') ||
      f.startsWith('src/application/external-agents/')
  },
  {
    id: 6,
    name: 'Domain Providers & Transports',
    message: 'feat(providers): dynamic universal adapter streaming, plugin seams and Claude SDK runtime',
    match: (f) => f.startsWith('src/adapters/') || f.startsWith('src/providers/')
  },
  {
    id: 7,
    name: 'Domain Surface, Affordances & Channels',
    message: 'feat(surface): surface affordance reactions, task lifecycle services and channel capability stores',
    match: (f) =>
      f.startsWith('src/channels/') ||
      f.startsWith('src/domain/surface/') ||
      f.startsWith('src/gateways/') ||
      f.startsWith('src/infrastructure/channels/')
  },
  {
    id: 8,
    name: 'Runtime Execution & Action Plane',
    message: 'feat(runtime): runtime composition root, intent-driven native tools, action handlers and session navigation',
    match: (f) =>
      f.startsWith('src/context/') ||
      f.startsWith('src/execution/') ||
      f.startsWith('src/loop/') ||
      f.startsWith('src/patch/') ||
      f.startsWith('src/runtime/') ||
      f.startsWith('src/storage/')
  },
  {
    id: 9,
    name: 'Core Services & Canonical Model Runtime',
    message: 'feat(services): canonical model runtime, tool call mapper, canvas workspace and media unfurl pipelines',
    match: (f) => f.startsWith('src/services/')
  },
  {
    id: 10,
    name: 'Core Bootstrap, API & CLI Tooling',
    message: 'feat(cli): CLI discovery federation, model runtime doctor, command center APIs and bootstrap wiring',
    match: (f) =>
      f.startsWith('src/acp/') ||
      f.startsWith('src/agents/') ||
      f.startsWith('src/api/') ||
      f.startsWith('src/bootstrap/') ||
      f.startsWith('src/cli/') ||
      f.startsWith('src/core/') ||
      f.startsWith('src/orchestrator/') ||
      f.startsWith('src/tools/') ||
      f.startsWith('src/types/') ||
      f === 'src/zavorth-cli.ts'
  },
  {
    id: 11,
    name: 'AI Gateway Web Surface',
    message: 'feat(ai-gateway): interactive canvas workspace, session management and CLI discovery UI',
    match: (f) => f.startsWith('src/ai-gateway/')
  },
  {
    id: 12,
    name: 'Desktop Shell & Compiled UI Assets',
    message: 'feat(apps): zavorth control shell, desktop packaging and updated static UI asset bundles',
    match: (f) => f.startsWith('apps/') || f.startsWith('src/zavorth-control/') || f.startsWith('assets/')
  },
  {
    id: 13,
    name: 'Developer Tooling, CI Scripts & Fixtures',
    message: 'chore(scripts): canvas E2E runner fixtures, boundary validation checks and asset sync scripts',
    match: (f) => f.startsWith('scripts/')
  },
  {
    id: 14,
    name: 'Architecture Docs & Runbooks',
    message: 'docs(architecture): update operational runbooks, capability guides and architecture notes',
    match: (f) => f.startsWith('docs/')
  },
  {
    id: 15,
    name: 'Unit, Integration & Certification Test Suites',
    message: 'test: comprehensive test suites for 4 pillars, canonical model runtime and canvas workspaces',
    match: (f) => f.startsWith('tests/')
  },
  {
    id: 16,
    name: 'Multi-Agent Survey Briefings & Operational Metadata',
    message: 'chore(agents): record phase 0 survey briefings, progress tracking and exploration traces',
    match: (f) => f.startsWith('.agents/') || f.startsWith('agents/')
  }
];

function run() {
  console.log('--- Collecting current git status ---');
  const raw = execSync('git status --porcelain -uall', { cwd: repoRoot, encoding: 'utf-8' }).trim().split('\n').filter(Boolean);
  console.log(`Total porcelain lines: ${raw.length}`);

  const batchMap = new Map();
  for (const b of batches) {
    batchMap.set(b.id, []);
  }

  const unmatched = [];
  for (const line of raw) {
    const status = line.slice(0, 2);
    const file = line.slice(3).trim();
    let assigned = false;
    for (const b of batches) {
      if (b.match(file)) {
        batchMap.get(b.id).push({ status, file });
        assigned = true;
        break;
      }
    }
    if (!assigned) {
      unmatched.push({ status, file });
    }
  }

  if (unmatched.length > 0) {
    console.error('FATAL: Found unmatched files:', unmatched);
    process.exit(1);
  }

  console.log('\n--- Batch Allocation Summary ---');
  for (const b of batches) {
    const list = batchMap.get(b.id);
    console.log(`Batch ${b.id.toString().padStart(2)}: ${list.length.toString().padStart(3)} files | ${b.name}`);
  }

  const dryRun = process.argv.includes('--dry-run');
  if (dryRun) {
    console.log('\nDry run complete. Exiting.');
    return;
  }

  console.log('\n--- Executing Atomic Commits ---');
  const commitReceipts = [];

  for (let batchId = 1; batchId <= 15; batchId++) {
    const b = batches.find(x => x.id === batchId);
    const list = batchMap.get(b.id);
    if (list.length === 0) {
      console.log(`Skipping Batch ${b.id} (0 files)`);
      continue;
    }

    console.log(`\nExecuting Batch ${b.id} (${list.length} files)...`);
    
    // Separate deleted vs added/modified
    const deleted = list.filter(item => item.status.includes('D')).map(i => i.file);
    const addedOrMod = list.filter(item => !item.status.includes('D')).map(i => i.file);

    if (deleted.length > 0) {
      for (const d of deleted) {
        execSync(`git rm -f --quiet "${d}"`, { cwd: repoRoot, stdio: 'inherit' });
      }
    }

    if (addedOrMod.length > 0) {
      const chunkSize = 50;
      for (let i = 0; i < addedOrMod.length; i += chunkSize) {
        const chunk = addedOrMod.slice(i, i + chunkSize);
        const quoted = chunk.map(f => `"${f}"`).join(' ');
        execSync(`git add -- ${quoted}`, { cwd: repoRoot, stdio: 'inherit' });
      }
    }

    // Commit
    const cmd = `git commit -m "${b.message}"`;
    execSync(cmd, { cwd: repoRoot, stdio: 'inherit' });

    const hash = execSync('git rev-parse --short HEAD', { cwd: repoRoot, encoding: 'utf-8' }).trim();
    console.log(`✓ Batch ${b.id} committed: ${hash} - ${b.message}`);
    commitReceipts.push({ batch: b.id, hash, message: b.message, fileCount: list.length });
  }

  // Pre-write commit receipts before batch 16 so it's included in batch 16
  const receiptsPath = path.join(repoRoot, '.agents', 'worker_p0_1', 'commit_receipts.json');
  fs.writeFileSync(receiptsPath, JSON.stringify(commitReceipts, null, 2), 'utf-8');

  // Batch 16: stage all .agents and agents
  const b16 = batches.find(x => x.id === 16);
  console.log(`\nExecuting Batch 16...`);
  execSync('git add -A -- .agents agents', { cwd: repoRoot, stdio: 'inherit' });
  execSync(`git commit -m "${b16.message}"`, { cwd: repoRoot, stdio: 'inherit' });
  const hash16 = execSync('git rev-parse --short HEAD', { cwd: repoRoot, encoding: 'utf-8' }).trim();
  console.log(`✓ Batch 16 committed: ${hash16} - ${b16.message}`);
  commitReceipts.push({ batch: 16, hash: hash16, message: b16.message, fileCount: 'all agent metadata' });

  // Update receipts with batch 16
  fs.writeFileSync(receiptsPath, JSON.stringify(commitReceipts, null, 2), 'utf-8');

  console.log('\n--- Post-Commit Verification ---');
  const statusAfter = execSync('git status --porcelain -uall', { cwd: repoRoot, encoding: 'utf-8' }).trim();
  if (statusAfter.length === 0) {
    console.log('SUCCESS: Working tree is 100% clean!');
  } else {
    console.log('WARNING: Working tree still has entries:');
    console.log(statusAfter);
  }
}

run();
