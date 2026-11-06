/**
 * Fails the build when the legacy memory paths come back.
 *
 * The memory plane has one owner: the scope. The old shapes are gone — a
 * scope derived from the last path segment, a scope rewritten every turn
 * ("the last scope seen"), a workspace hint on a recall, a filter where a
 * null scope means global, a legacy gateway resolver, a single vector
 * collection shared by every project, a parallel learning store, an orphan
 * `memory-repair` command. Every one of them was a way for a memory to leak
 * across projects, and every one of them has a replacement.
 *
 *   npx tsx scripts/check-memory-legacy-purge.ts        (verify, exit 1 on residue)
 *
 * The gate is textual on purpose: a rule that only the compiler can see
 * cannot catch a string that reaches the database at runtime. It reads the
 * tree the way the runtime reads it — the code, not the history.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The extensions that can carry a rule into the runtime. */
const CODE_EXTENSIONS = ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.py'] as const;

/**
 * The tree the purge covers.
 *
 * `docs/` is the history of the purge — it names the residues on purpose —
 * and it is not code. `node_modules`, `dist` and `coverage` are build
 * output, not the tree.
 */
const TREE_ROOTS = ['src', 'tests', 'scripts', 'sdk', 'apps', 'packages'] as const;

/**
 * The memory plane: the subject of the purge.
 *
 * The markers are checked here, and only here: a word like "legacy" in an
 * unrelated subsystem is a word, while a word like "legacy" in the memory
 * plane is a path that survived its replacement.
 */
const MEMORY_ROOTS = ['src/domain/memory', 'src/contracts/memory'] as const;

/**
 * The recall surfaces: everywhere a recall can be asked for.
 *
 * A hint that reaches a recall is a hint that can point a recall at another
 * project, so the rule follows the recall, not the directory that happens to
 * hold the type.
 */
const RECALL_ROOTS = [...MEMORY_ROOTS, 'src/api/public', 'sdk/typescript/src'] as const;

/** The gate names the residues to look for; it cannot be its own residue. */
const SELF_PATH = 'scripts/check-memory-legacy-purge.ts';

type Rule = {
  /** What the residue is, in the words of the owner. */
  label: string;
  /** The literal that must not survive. */
  needle: string;
  /** The roots the rule reads. */
  roots: readonly string[];
  /**
   * When present, the line may carry the needle only if it also carries
   * this text. It is the single exception of the gate: the one line that
   * removes the residue is allowed to name it.
   */
  allowedWhenLineContains?: string;
};

const RULES: readonly Rule[] = [
  {
    label: 'the scope derived from the last path segment',
    needle: 'deriveWorkspaceScope',
    roots: TREE_ROOTS,
  },
  {
    label: 'the "last scope seen" rule (the scope rewritten every turn)',
    needle: 'workspaceScopeBySession',
    roots: TREE_ROOTS,
  },
  {
    label: 'the filter where a null scope means global',
    needle: 'workspaceScopeFilter',
    roots: TREE_ROOTS,
  },
  {
    label: 'the workspace hint on a recall (the scope decides, never a caller)',
    needle: 'workspaceHint',
    roots: RECALL_ROOTS,
  },
  {
    label: 'the legacy gateway workspace resolver',
    needle: 'resolveLegacyUnifiedGatewayWorkspaceContext',
    roots: TREE_ROOTS,
  },
  {
    label: 'the single vector collection shared by every project',
    needle: 'mnemos_vault',
    roots: TREE_ROOTS,
  },
  {
    label: 'the global scope of the old memory (there is no global scope)',
    needle: 'legacy-global',
    roots: TREE_ROOTS,
  },
  {
    label: 'the orphan doctor suggestion (the real command is zavorth doctor --fix)',
    needle: 'memory-repair',
    roots: TREE_ROOTS,
  },
  {
    label: 'the parallel learning store (the memory plane has one owner)',
    needle: 'zavorth_learning_memory',
    roots: TREE_ROOTS,
    allowedWhenLineContains: 'DROP TABLE IF EXISTS',
  },
];

/**
 * The markers of a path that survived its replacement.
 *
 * `@deprecated` and `TODO-legacy` are the explicit annotations. `compat` and
 * `legacy` are matched as whole words: "forward-compatible" is a property of
 * an interface, "forward-compat" is a path that nobody owns.
 */
const MEMORY_MARKERS: readonly { label: string; pattern: RegExp }[] = [
  { label: 'the "@deprecated" annotation', pattern: /@deprecated/u },
  { label: 'the "TODO-legacy" marker', pattern: /TODO-legacy/u },
  { label: 'the word "compat" (a path that kept the old shape)', pattern: /\bcompat\b/iu },
  { label: 'the word "legacy" (a path that kept the old shape)', pattern: /\blegacy\b/iu },
];

type Residue = {
  rule: string;
  file: string;
  line: number;
  text: string;
};

const toPosix = (value: string): string => value.split(path.sep).join('/');

/** Every code file under a root, without the build output. */
function codeFiles(roots: readonly string[]): string[] {
  const found: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'coverage') {
          continue;
        }
        walk(absolute);
        continue;
      }
      if (!CODE_EXTENSIONS.includes(path.extname(entry.name) as (typeof CODE_EXTENSIONS)[number])) {
        continue;
      }
      const relative = toPosix(path.relative(projectRoot, absolute));
      if (relative === SELF_PATH) {
        continue;
      }
      found.push(absolute);
    }
  };
  for (const root of roots) {
    const absoluteRoot = path.join(projectRoot, root);
    if (!fs.existsSync(absoluteRoot)) {
      continue;
    }
    walk(absoluteRoot);
  }
  return found;
}

function scanRule(rule: Rule): Residue[] {
  const residue: Residue[] = [];
  for (const file of codeFiles(rule.roots)) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/u);
    lines.forEach((text, index) => {
      if (!text.includes(rule.needle)) {
        return;
      }
      if (rule.allowedWhenLineContains && text.includes(rule.allowedWhenLineContains)) {
        return;
      }
      residue.push({
        rule: rule.label,
        file: toPosix(path.relative(projectRoot, file)),
        line: index + 1,
        text: text.trim(),
      });
    });
  }
  return residue;
}

function scanMemoryMarkers(): Residue[] {
  const residue: Residue[] = [];
  for (const file of codeFiles(MEMORY_ROOTS)) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/u);
    lines.forEach((text, index) => {
      for (const marker of MEMORY_MARKERS) {
        if (!marker.pattern.test(text)) {
          continue;
        }
        residue.push({
          rule: marker.label,
          file: toPosix(path.relative(projectRoot, file)),
          line: index + 1,
          text: text.trim(),
        });
      }
    });
  }
  return residue;
}

/**
 * The names of the memory plane.
 *
 * A file named after a dead path keeps that path alive in every import that
 * mentions it: the name is the first thing a reader meets.
 */
function scanMemoryFileNames(): Residue[] {
  const residue: Residue[] = [];
  for (const root of MEMORY_ROOTS) {
    const absoluteRoot = path.join(projectRoot, root);
    if (!fs.existsSync(absoluteRoot)) {
      continue;
    }
    const walk = (directory: string): void => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'coverage') {
            continue;
          }
          walk(absolute);
          continue;
        }
        if (!entry.name.match(/legacy|compat|deprecated/iu)) {
          continue;
        }
        residue.push({
          rule: 'the name of a file that keeps a dead path alive',
          file: toPosix(path.relative(projectRoot, absolute)),
          line: 0,
          text: entry.name,
        });
      }
    };
    walk(absoluteRoot);
  }
  return residue;
}

const residues: Residue[] = [
  ...RULES.flatMap((rule) => scanRule(rule)),
  ...scanMemoryMarkers(),
  ...scanMemoryFileNames(),
];

if (residues.length > 0) {
  console.error('[memory-legacy-purge] FAIL: the legacy memory paths came back.');
  for (const item of residues) {
    console.error(`  ${item.file}:${item.line} - ${item.rule}`);
    console.error(`    ${item.text}`);
  }
  console.error(
    `[memory-legacy-purge] ${residues.length} residue(s). The memory plane has one owner: the scope.`,
  );
  process.exit(1);
}

console.log(
  `[memory-legacy-purge] OK: ${RULES.length} legacy rules and ${MEMORY_MARKERS.length} memory markers hold; the memory plane has one owner: the scope.`,
);
process.exit(0);
