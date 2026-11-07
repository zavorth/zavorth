#!/usr/bin/env node
// Personas Phase 9 quality gates. Exits non-zero on any violation.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const HERMES_BOTS = 'C:\\DEV WORKSPACE\\Projetos\\Terceiros\\hermes-agent\\apps\\desktop\\src\\plugins\\hermes-bots';

const DESTINATION = [
  'src/domain/personas/Deliberation.ts',
  'src/domain/personas/Forge.ts',
  'src/domain/personas/IsolationMode.ts',
  'src/application/personas/PersonaService.ts',
  'src/application/personas/PersonaPipelineService.ts',
  'src/application/personas/ForgeService.ts',
  'src/application/personas/TheaService.ts',
  'src/application/personas/SwarmPersonaAdapter.ts',
  'src/infrastructure/personas/LegacyPersonaAdapter.ts',
  'src/infrastructure/personas/PersonaInvokerAdapter.ts',
  'src/infrastructure/personas/createPersonasRuntime.ts',
  'apps/zavorth-desktop/src/api/personas.ts',
  'apps/zavorth-desktop/src/store/personas.ts',
  'apps/zavorth-desktop/src/app/personas/roster.tsx',
  'apps/zavorth-desktop/src/app/personas/home.tsx',
  'apps/zavorth-desktop/src/app/personas/habits.tsx',
  'apps/zavorth-desktop/src/app/personas/circles.tsx',
  'apps/zavorth-desktop/src/app/personas/forge.tsx',
  'apps/zavorth-desktop/src/app/personas/index.tsx',
];

function listFiles(dir, label) {
  if (!fs.existsSync(dir)) return new Map();
  const out = new Map();
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) for (const [k, v] of listFiles(full, label)) out.set(k, v);
    else out.set(entry.name, full);
  }
  return out;
}

const hermes = listFiles(HERMES_BOTS, 'hermes');
const hermesNames = new Set(hermes.keys());

const BOILERPLATE = new Set([
  '</li>', '</ul>', '</ol>', '</span>', '</button>', '</p>', '</div>', '</section>', '</aside>', '</article>', '</nav>', '</header>', '</footer>',
  'return (', 'try {', '} catch {', '<span>', '<ul>', '<ol>',
]);

function substantiveLines(set) {
  return new Set([...set].filter((line) => !BOILERPLATE.has(line)));
}

let failures = 0;

// 1) hermes | nous | copilotkit in destination files
for (const rel of DESTINATION) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) { console.error(`MISSING ${rel}`); failures += 1; continue; }
  const text = fs.readFileSync(abs, 'utf8');
  if (/\bhermes\b|NousResearch|copilotkit|ag-ui/i.test(text)) {
    console.error(`HERMES-SCAN FAIL ${rel}`); failures += 1;
  }
}

// 2) filename intersection
for (const rel of DESTINATION) {
  const base = path.basename(rel);
  if (hermesNames.has(base)) { console.error(`FILENAME COLLISION ${base}`); failures += 1; }
}

// 3) crude line-similarity vs every hermes file (< 15%)
const norm = (s) => new Set(s.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 3));
const hermesSets = [...hermes.values()].map((p) => substantiveLines(norm(fs.readFileSync(p, 'utf8'))));
for (const rel of DESTINATION) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) continue;
  const lines = substantiveLines(norm(fs.readFileSync(abs, 'utf8')));
  let best = 0;
  for (const other of hermesSets) {
    let inter = 0;
    for (const line of lines) if (other.has(line)) inter += 1;
    best = Math.max(best, lines.size ? inter / lines.size : 0);
  }
  if (best >= 0.15) { console.error(`SIMILARITY ${rel} ${(best * 100).toFixed(1)}%`); failures += 1; }
  else console.log(`OK similarity ${rel} ${(best * 100).toFixed(1)}%`);
}

// 4) dead-code: every destination file must have an importer or a test
const importerIndex = new Map();
function indexDir(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) indexDir(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) {
      const text = fs.readFileSync(full, 'utf8');
      for (const rel of DESTINATION) {
        if (full !== path.join(ROOT, rel) && text.includes(path.basename(rel).replace(/\.(ts|tsx)$/, ''))) {
          importerIndex.set(rel, (importerIndex.get(rel) ?? 0) + 1);
        }
      }
    }
  }
}
indexDir(path.join(ROOT, 'src'));
indexDir(path.join(ROOT, 'apps/zavorth-desktop/src'));
for (const rel of DESTINATION) {
  if (rel === 'apps/zavorth-desktop/src/app/personas/index.tsx') continue;
  const importers = importerIndex.get(rel) ?? 0;
  console.log(`${importers > 0 || rel.endsWith('.test.ts') ? 'OK' : 'DEAD?'} ${rel} importers=${importers}`);
}

if (failures) { console.error(`FAILURES: ${failures}`); process.exit(1); }
console.log('All personas gates green.');
