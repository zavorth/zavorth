import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'url';

/**
 * The question "is this the owner?" has one answer in the runtime.
 *
 * The owner is named by a role and by an identity, and every surface used to
 * answer the question with a rule of its own. This gate keeps the answer in
 * the canonical module: a new comparison outside it fails the build instead
 * of inventing a third vocabulary.
 *
 * The gate also resolves the import of the canonical module. A wrong relative
 * depth looks exactly like a correct one in the source text, and only breaks
 * when the module is loaded.
 */

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const canonicalRelative = 'src/domain/governance/domain/actors/OwnerAuthority.ts';
const canonicalAbsolute = path.join(rootDir, canonicalRelative);

const read = (relative) => fs.readFileSync(path.join(rootDir, relative), 'utf8');

const failures = [];

const canonical = read(canonicalRelative);
for (const symbol of ['isOwnerRole', 'isOwnerIdentity', 'ownerIdentities']) {
  if (!canonical.includes(symbol)) {
    failures.push(`${canonicalRelative} must export ${symbol}`);
  }
}

/**
 * A role compared with an owner token. The tokens are the ones that only
 * ever name the owner: a role that means "approver" or "operator" in another
 * vocabulary is not an owner check.
 */
const OWNER_ROLE_PATTERNS = [
  /\b\w*[Rr]ole\w*\s*[!=]==?\s*['"](owner|local_owner|local-owner)['"]/g,
  /['"](owner|local_owner|local-owner)['"]\s*[!=]==?\s*\b\w*[Rr]ole\w*/g,
];

/** The configured owners tested by hand. */
const OWNER_IDENTITY_PATTERN = /\ballowedUserIds\b\s*\.\s*includes\(/g;

/** Any import that claims to reach the canonical module. */
const OWNER_AUTHORITY_IMPORT_PATTERN = /from\s+'([^']*OwnerAuthority(?:\.js)?)'/g;

function collectSourceFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const srcDir = path.join(rootDir, 'src');
for (const file of collectSourceFiles(srcDir)) {
  const relative = path.relative(rootDir, file).replaceAll('\\', '/');
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
    for (const pattern of [...OWNER_ROLE_PATTERNS, OWNER_IDENTITY_PATTERN]) {
      pattern.lastIndex = 0;
      const match = pattern.exec(line);
      if (match) {
        failures.push(
          `${relative}:${index + 1}: the owner check must come from the canonical module ("${match[0].trim()}")`,
        );
      }
    }
  });

  if (relative === canonicalRelative) continue;

  OWNER_AUTHORITY_IMPORT_PATTERN.lastIndex = 0;
  let importMatch = OWNER_AUTHORITY_IMPORT_PATTERN.exec(content);
  while (importMatch) {
    const specifier = importMatch[1];
    const resolved = path.resolve(path.dirname(file), specifier.replace(/\.js$/, '.ts'));
    if (resolved !== canonicalAbsolute || !fs.existsSync(resolved)) {
      failures.push(
        `${relative}: the import "${specifier}" does not resolve to ${canonicalRelative}`,
      );
    }
    importMatch = OWNER_AUTHORITY_IMPORT_PATTERN.exec(content);
  }
}

if (failures.length > 0) {
  console.error('[FAIL] check-owner-authority-gate: the owner of the installation is decided outside the canonical module\n');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log('[PASS] check-owner-authority-gate: every owner check comes from the canonical module.');
