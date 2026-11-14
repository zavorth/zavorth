import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * CI Agnostic Ratchet
 * 
 * Verifies that vendor-specific literals ('gemini', 'telegram', 'openai', 'discord', 'anthropic', 'claude')
 * do not leak outside adapter, plugin, and channel boundaries.
 * 
 * Invariant:
 * "Core is provider-agnostic and channel-agnostic — vendor-specific literals
 * belong in src/providers/plugins/<id>, src/adapters/providers/<id>, or src/gateways/channels/<id>.
 * Register capabilities via the SDK instead."
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configPath = path.join(repoRoot, 'config', 'agnostic-ratchet.json');
const updateBaseline = process.argv.includes('--update-baseline');
const jsonOutput = process.argv.includes('--json');

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function loadConfig() {
  if (!fs.existsSync(configPath)) {
    console.error(`Missing agnostic ratchet configuration at: ${toPosix(path.relative(repoRoot, configPath))}`);
    console.error('Run: node scripts/agnostic-ratchet.mjs --update-baseline');
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

/**
 * Versioned source files under `src`, relative to the repo root and posix-named.
 *
 * Derived from git's index rather than the filesystem on purpose: a directory
 * walk cannot tell a source from the compiled `.js` copied beside it, and this
 * gate's whole value is measuring sources. A build materialises `index.js`
 * next to `index.ts`, and the walker counted both — the same violation twice —
 * so the gate turned red on a tree nobody had changed.
 *
 * `--cached` also means a pending deletion is the one place disk and index can
 * disagree, so the reader below falls back to the index for it: removing a
 * file must not silently remove its violations from the count until that
 * deletion is actually staged.
 */
function listVersionedSources(ignoredDirs) {
  const listed = execFileSync('git', ['ls-files', '--cached', '-z', '--', 'src'], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  const files = [];
  for (const rel of listed.split('\0')) {
    if (!rel) continue;
    const name = rel.slice(rel.lastIndexOf('/') + 1);
    const rest = rel.startsWith('src/') ? rel.slice('src/'.length) : rel;
    if (rest.split('/').some((segment) => ignoredDirs.has(segment))) continue;
    if (
      /\.(ts|tsx|js|mjs|cjs)$/.test(name) &&
      !name.includes('.test.') &&
      !name.includes('.spec.') &&
      !name.includes('.mock.')
    ) {
      files.push(rel);
    }
  }
  return files;
}

/** Reads a versioned source, preferring the working copy over the index. */
function readVersionedFile(relPath) {
  const absPath = path.join(repoRoot, relPath);
  if (fs.existsSync(absPath)) {
    return fs.readFileSync(absPath, 'utf8');
  }
  return execFileSync('git', ['show', `:${relPath}`], { cwd: repoRoot, encoding: 'utf8' });
}

function isAdapterOrCatalog(relPath, config) {
  for (const boundary of config.adapterBoundaries) {
    if (relPath.startsWith(boundary)) return true;
  }
  for (const pattern of config.catalogDataPatterns) {
    if (relPath.includes(pattern) || relPath.endsWith(pattern)) return true;
  }
  return false;
}

function scanFiles(config) {
  const ignoredSet = new Set(config.ignoredPaths);
  const allSourceFiles = listVersionedSources(ignoredSet);
  const vendors = Object.keys(config.ceilings);

  const results = {};
  for (const vendor of vendors) {
    results[vendor] = {
      vendor,
      ceiling: config.ceilings[vendor],
      filesCount: 0,
      occurrencesCount: 0,
      violations: []
    };
  }

  const vendorRegexes = {};
  for (const vendor of vendors) {
    vendorRegexes[vendor] = {
      literal: new RegExp(`['"\`]${vendor}['"\`]`, 'gi'),
      word: new RegExp(`\\b${vendor}\\b`, 'gi')
    };
  }

  for (const relPath of allSourceFiles) {
    if (isAdapterOrCatalog(relPath, config)) continue;

    const rawContent = readVersionedFile(relPath);
    // Collapse quote-join evasion ('gemi' + 'ni' -> 'gemini') so split literals cannot slip past.
    const content = rawContent.replace(/(['"`])\s*\+\s*(['"`])/g, '');
    const lines = content.split(/\r?\n/);

    for (const vendor of vendors) {
      const { literal } = vendorRegexes[vendor];
      const literalMatches = content.match(literal);
      
      if (literalMatches && literalMatches.length > 0) {
        results[vendor].filesCount++;
        results[vendor].occurrencesCount += literalMatches.length;

        lines.forEach((line, idx) => {
          if (literal.test(line)) {
            literal.lastIndex = 0;
            results[vendor].violations.push({
              file: relPath,
              line: idx + 1,
              snippet: line.trim().slice(0, 100)
            });
          }
          literal.lastIndex = 0;
        });
      }
    }
  }

  return results;
}

function run() {
  const config = loadConfig();
  const scan = scanFiles(config);
  const metric = config.metric || 'files';

  if (updateBaseline) {
    const newCeilings = {};
    for (const [vendor, data] of Object.entries(scan)) {
      newCeilings[vendor] = metric === 'occurrences' ? data.occurrencesCount : data.filesCount;
    }

    const raised = Object.entries(newCeilings).filter(
      ([vendor, count]) => Number.isFinite(config.ceilings[vendor]) && count > config.ceilings[vendor]
    );
    if (raised.length > 0) {
      console.error('[agnostic-ratchet] REFUSING baseline update: the ratchet is monotonic (ceilings only decrease).');
      for (const [vendor, count] of raised) {
        console.error(`  - ${vendor}: current ceiling ${config.ceilings[vendor]} -> proposed ${count} (+${count - config.ceilings[vendor]})`);
      }
      console.error('Drain violations under the ceiling (register capabilities via the SDK), then run --update-baseline again.');
      process.exit(1);
    }

    const updatedConfig = {
      ...config,
      updatedAt: new Date().toISOString(),
      ceilings: newCeilings
    };

    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, `${JSON.stringify(updatedConfig, null, 2)}\n`, 'utf8');
    console.log(`[agnostic-ratchet] Baseline successfully updated at ${toPosix(path.relative(repoRoot, configPath))}`);
    for (const [v, c] of Object.entries(newCeilings)) {
      console.log(`  - ${v}: ${c} ${metric}`);
    }
    process.exit(0);
  }

  let failed = false;
  const failureDetails = [];
  const improvements = [];

  for (const [vendor, data] of Object.entries(scan)) {
    const current = metric === 'occurrences' ? data.occurrencesCount : data.filesCount;
    const ceiling = data.ceiling;

    if (current > ceiling) {
      failed = true;
      failureDetails.push({
        vendor,
        current,
        ceiling,
        overflow: current - ceiling,
        violations: data.violations
      });
    } else if (current < ceiling) {
      improvements.push({
        vendor,
        current,
        ceiling,
        reduction: ceiling - current
      });
    }
  }

  if (jsonOutput) {
    console.log(JSON.stringify({ passed: !failed, scan, improvements, failureDetails }, null, 2));
    process.exit(failed ? 1 : 0);
  }

  console.log('\n======================================================');
  console.log('   ZAVORTH ARCHITECTURAL CI AGNOSTIC RATCHET');
  console.log('======================================================\n');

  console.log('Current Status:');
  for (const [vendor, data] of Object.entries(scan)) {
    const current = metric === 'occurrences' ? data.occurrencesCount : data.filesCount;
    const icon = current > data.ceiling ? 'FAIL' : current < data.ceiling ? 'DOWN' : 'OK';
    console.log(`  [${icon}] ${vendor.padEnd(10)}: ${current} / ceiling ${data.ceiling} (${metric})`);
  }

  if (improvements.length > 0) {
    console.log('\nRatchet Improvement Detected! The following counts decreased:');
    for (const imp of improvements) {
      console.log(`  - ${imp.vendor}: ${imp.ceiling} -> ${imp.current} (reduced by ${imp.reduction})`);
    }
    console.log('Run "node scripts/agnostic-ratchet.mjs --update-baseline" to lock in the new lower ceiling.\n');
  }

  if (failed) {
    console.error('\n[agnostic-ratchet] CI FAILURE: Vendor occurrence ceiling exceeded!');
    console.error(`Design Invariant: "${config.intent}"\n`);

    for (const f of failureDetails) {
      console.error(`Vendor '${f.vendor}' exceeded ceiling: current ${f.current} > allowed ${f.ceiling} (+${f.overflow})`);
      console.error('Recent / sample occurrences outside adapters:');
      for (const v of f.violations.slice(0, 10)) {
        console.error(`  - ${v.file}:${v.line} -> ${v.snippet}`);
      }
      if (f.violations.length > 10) {
        console.error(`  ... and ${f.violations.length - 10} more.`);
      }
      console.error('');
    }

    process.exit(1);
  }

  console.log('\n[agnostic-ratchet] PASS: All vendor occurrences within architectural ceilings.\n');
  process.exit(0);
}

run();
