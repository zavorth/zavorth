import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * CI Env Boundary Ratchet (the freeze).
 *
 * Verifies that direct `process.env` reads do not spread outside the config
 * layer. Only `src/config/**` may read the process environment; every other
 * layer must receive values through options, constructors, or the config
 * facade (see ZavorthMemoryPlaneService runtime options as the pattern).
 *
 * Invariant:
 * "The environment is a config-layer concern — services, CLI, tools, channels
 * and surfaces receive resolved values, never raw process.env. Secrets stay in
 * .env and travel as SecretRef; behavior lives in zavorth.yml. New direct env
 * reads outside src/config/** fail CI."
 *
 * Metric: files outside src/config/** containing at least one direct
 * process.env read (tests/mocks/specs excluded, same as agnostic-ratchet).
 * Ceilings only decrease via --update-baseline (monotonic, like agnostic).
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configPath = path.join(repoRoot, 'config', 'env-boundary-ratchet.json');
const updateBaseline = process.argv.includes('--update-baseline');
const jsonOutput = process.argv.includes('--json');

const ENV_READ_PATTERN = /process\.env(?:\.([A-Za-z_$][A-Za-z0-9_$]*)|\[)/g;
const SECRET_PATTERN = /KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|PRIVATE_|CERT|SIGNING/;
const RUNTIME_ALLOWLIST = new Set([
  'NODE_ENV',
  'PATH',
  'HOME',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'WINDIR',
  'OS',
  'PLATFORM',
  'PWD',
  'SHELL',
  'TERM',
  'CI',
  'TMPDIR',
  'TEMP',
  'TMP',
  'NUMBER_OF_PROCESSORS',
  'COMSPEC',
  'PATHEXT',
]);

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function loadConfig() {
  if (!fs.existsSync(configPath)) {
    console.error(`Missing env boundary configuration at: ${toPosix(path.relative(repoRoot, configPath))}`);
    console.error('Run: node scripts/env-boundary-ratchet.mjs --update-baseline');
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

function walk(dir, ignoredDirs) {
  let files = [];
  try {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ignoredDirs.has(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        files = files.concat(walk(full, ignoredDirs));
      } else if (ent.isFile()) {
        if (
          /\.(ts|tsx|js|mjs|cjs)$/.test(ent.name) &&
          !ent.name.includes('.test.') &&
          !ent.name.includes('.spec.') &&
          !ent.name.includes('.mock.')
        ) {
          files.push(full);
        }
      }
    }
  } catch {
    // Gracefully handle unreadable directories
  }
  return files;
}

function classifyVar(name) {
  if (!name) return 'dynamic';
  if (SECRET_PATTERN.test(name)) return 'secret';
  if (RUNTIME_ALLOWLIST.has(name)) return 'runtime';
  return 'behavioral';
}

function scanFiles(config) {
  const ignoredSet = new Set(config.ignoredPaths);
  const boundaryPaths = Array.isArray(config.boundaryPaths) && config.boundaryPaths.length > 0
    ? config.boundaryPaths
    : ['src/config/'];
  const allSourceFiles = walk(path.join(repoRoot, 'src'), ignoredSet);

  const categories = Object.keys(config.ceilings);
  const results = {};
  for (const category of categories) {
    results[category] = { category, ceiling: config.ceilings[category], filesCount: 0, violations: [] };
  }

  for (const absPath of allSourceFiles) {
    const relPath = toPosix(path.relative(repoRoot, absPath));
    if (boundaryPaths.some((prefix) => relPath.startsWith(prefix))) continue;

    const content = fs.readFileSync(absPath, 'utf8');
    const lines = content.split(/\r?\n/);
    const foundCategories = new Set();
    const fileViolations = [];

    lines.forEach((line, idx) => {
      ENV_READ_PATTERN.lastIndex = 0;
      let match;
      while ((match = ENV_READ_PATTERN.exec(line)) !== null) {
        const category = classifyVar(match[1]);
        if (categories.includes(category)) {
          foundCategories.add(category);
          fileViolations.push({ file: relPath, line: idx + 1, snippet: line.trim().slice(0, 100) });
        }
      }
    });

    for (const category of foundCategories) {
      results[category].filesCount++;
      results[category].violations.push(...fileViolations.filter((v) => classifyVarInLine(v.snippet, category)));
    }
  }

  return results;
}

function classifyVarInLine(snippet, category) {
  ENV_READ_PATTERN.lastIndex = 0;
  let match;
  while ((match = ENV_READ_PATTERN.exec(snippet)) !== null) {
    if (classifyVar(match[1]) === category) return true;
  }
  return false;
}

function run() {
  const config = loadConfig();
  const scan = scanFiles(config);

  if (updateBaseline) {
    const newCeilings = {};
    for (const [category, data] of Object.entries(scan)) {
      newCeilings[category] = data.filesCount;
    }

    const raised = Object.entries(newCeilings).filter(
      ([category, count]) => Number.isFinite(config.ceilings[category]) && count > config.ceilings[category],
    );
    if (raised.length > 0) {
      console.error('[env-boundary-ratchet] REFUSING baseline update: the ratchet is monotonic (ceilings only decrease).');
      for (const [category, count] of raised) {
        console.error(`  - ${category}: current ceiling ${config.ceilings[category]} -> proposed ${count} (+${count - config.ceilings[category]})`);
      }
      console.error('Move env reads into src/config/** (or delete them), then run --update-baseline again.');
      process.exit(1);
    }

    const updatedConfig = {
      ...config,
      updatedAt: new Date().toISOString(),
      ceilings: newCeilings,
    };
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, `${JSON.stringify(updatedConfig, null, 2)}\n`, 'utf8');
    console.log(`[env-boundary-ratchet] Baseline successfully updated at ${toPosix(path.relative(repoRoot, configPath))}`);
    for (const [category, count] of Object.entries(newCeilings)) {
      console.log(`  - ${category}: ${count} files`);
    }
    process.exit(0);
  }

  let failed = false;
  const failureDetails = [];
  const improvements = [];

  for (const [category, data] of Object.entries(scan)) {
    if (data.filesCount > data.ceiling) {
      failed = true;
      failureDetails.push({ category, current: data.filesCount, ceiling: data.ceiling });
    } else if (data.filesCount < data.ceiling) {
      improvements.push({ category, current: data.filesCount, ceiling: data.ceiling });
    }
  }

  if (jsonOutput) {
    console.log(JSON.stringify({ passed: !failed, scan, improvements, failureDetails }, null, 2));
    process.exit(failed ? 1 : 0);
  }

  console.log('\n======================================================');
  console.log('   ZAVORTH ARCHITECTURAL CI ENV BOUNDARY RATCHET');
  console.log('======================================================\n');
  console.log('Files outside src/config/** with direct process.env reads:');
  for (const [category, data] of Object.entries(scan)) {
    const icon = data.filesCount > data.ceiling ? 'FAIL' : data.filesCount < data.ceiling ? 'DOWN' : 'OK';
    console.log(`  [${icon}] ${category.padEnd(12)}: ${data.filesCount} / ceiling ${data.ceiling} (files)`);
  }

  if (improvements.length > 0) {
    console.log('\nRatchet Improvement Detected! Counts decreased:');
    for (const imp of improvements) {
      console.log(`  - ${imp.category}: ${imp.ceiling} -> ${imp.current}`);
    }
    console.log('Run "node scripts/env-boundary-ratchet.mjs --update-baseline" to lock in the new lower ceiling.\n');
  }

  if (failed) {
    console.error('\n[env-boundary-ratchet] CI FAILURE: env boundary ceiling exceeded!');
    console.error(`Design Invariant: "${config.intent}"\n`);
    for (const f of failureDetails) {
      console.error(`Category '${f.category}' exceeded ceiling: current ${f.current} > allowed ${f.ceiling}`);
      const samples = (scan[f.category].violations || []).slice(0, 10);
      for (const v of samples) {
        console.error(`  - ${v.file}:${v.line} -> ${v.snippet}`);
      }
    }
    console.error('');
    process.exit(1);
  }

  console.log('\n[env-boundary-ratchet] PASS: no new direct env reads outside src/config/**.\n');
  process.exit(0);
}

run();
