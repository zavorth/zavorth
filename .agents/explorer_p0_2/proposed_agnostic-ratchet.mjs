import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * CI Agnostic Ratchet
 * 
 * Verifies that vendor-specific literals ('gemini', 'telegram', 'openai', 'discord')
 * do not leak outside adapter, plugin, and channel boundaries.
 * 
 * Invariant:
 * "Core is provider-agnostic and channel-agnostic — vendor-specific literals
 * belong in src/providers/plugins/<id> or src/gateways/channels/<id>.
 * Register capabilities via the SDK instead."
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const configPath = path.join(repoRoot, 'config', 'agnostic-ratchet.json');
const updateBaseline = process.argv.includes('--update-baseline');
const verbose = process.argv.includes('--verbose');
const jsonOutput = process.argv.includes('--json');

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function loadConfig() {
  // If config/agnostic-ratchet.json exists in root, load it;
  // otherwise fallback to local agent default or raise error.
  if (fs.existsSync(configPath)) {
    return JSON.parse(fs.readFileSync(configPath, 'utf8'));
  }
  
  // Default specification if config file has not yet been placed in config/
  return {
    schemaVersion: 1,
    description: "Architectural CI Ratchet: enforces zero vendor leakage outside adapters.",
    intent: "Core is provider-agnostic and channel-agnostic — vendor-specific literals belong in src/providers/plugins/<id> or src/gateways/channels/<id>. Register via the SDK instead.",
    ignoredPaths: [
      'node_modules',
      '.git',
      '.agents',
      'dist',
      'dist-ops',
      'build',
      'coverage',
      '.next',
      '.turbo',
      'tests',
      '__tests__'
    ],
    adapterBoundaries: [
      'src/providers/',
      'src/adapters/',
      'src/gateways/channels/'
    ],
    catalogDataPatterns: [
      '/catalog/',
      '/catalogs/',
      '/manifests/',
      '.manifest.ts',
      '.plugin.ts',
      '/locales/',
      'src/i18n/'
    ],
    ceilings: {
      gemini: 26,
      telegram: 83,
      openai: 34,
      discord: 94
    },
    metric: "files" // "files" or "occurrences"
  };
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
        if (/\.(ts|tsx|js|mjs|cjs)$/.test(ent.name) &&
            !ent.name.includes('.test.') &&
            !ent.name.includes('.spec.') &&
            !ent.name.includes('.mock.')) {
          files.push(full);
        }
      }
    }
  } catch {
    // Gracefully handle unreadable directories
  }
  return files;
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
  const allSourceFiles = walk(path.join(repoRoot, 'src'), ignoredSet);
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

  // Token regex for case-insensitive literal occurrence
  // Matches 'vendor', "vendor", `vendor`
  const vendorRegexes = {};
  for (const vendor of vendors) {
    vendorRegexes[vendor] = {
      literal: new RegExp(`['"\`]${vendor}['"\`]`, 'gi'),
      word: new RegExp(`\\b${vendor}\\b`, 'gi')
    };
  }

  for (const absPath of allSourceFiles) {
    const relPath = toPosix(path.relative(repoRoot, absPath));
    if (isAdapterOrCatalog(relPath, config)) continue;

    const content = fs.readFileSync(absPath, 'utf8');
    const lines = content.split(/\r?\n/);

    for (const vendor of vendors) {
      const { literal, word } = vendorRegexes[vendor];
      const literalMatches = content.match(literal);
      
      if (literalMatches && literalMatches.length > 0) {
        results[vendor].filesCount++;
        results[vendor].occurrencesCount += literalMatches.length;

        // Collect exact line numbers
        lines.forEach((line, idx) => {
          if (literal.test(line)) {
            // Reset regex lastIndex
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
